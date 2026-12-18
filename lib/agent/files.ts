import { extractText, getDocumentProxy } from "unpdf";
import mammoth from "mammoth";

export type IncomingFile = { name: string; mime: string; data: string };
export type PreparedFile = {
  name: string;
  mime: string;
  text?: string;
  image?: string;
  size: number;
};
const maxFileBytes = 5 * 1024 * 1024;
const maxImageBytes = 2 * 1024 * 1024;
const textMime = new Set(["text/plain", "text/markdown", "text/csv"]);
const images = new Set(["image/png", "image/jpeg", "image/webp"]);
const supported = new Set([
  ...textMime,
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ...images,
]);

export async function prepareFiles(input: unknown): Promise<PreparedFile[]> {
  if (!Array.isArray(input) || input.length > 4)
    throw new Error("一次最多上传 4 个文件。");
  let total = 0;
  const result: PreparedFile[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object") throw new Error("附件格式无效。");
    const file = raw as Partial<IncomingFile>;
    if (
      typeof file.data !== "string" ||
      typeof file.mime !== "string" ||
      typeof file.name !== "string"
    )
      throw new Error("附件格式无效。");
    const mime = file.mime.toLowerCase();
    if (!supported.has(mime))
      throw new Error(
        `暂不支持 ${file.name}。请上传 PDF、DOCX、TXT、MD、CSV、PNG、JPG 或 WEBP。`,
      );
    if (file.data.length > Math.ceil((maxFileBytes * 4) / 3) + 16)
      throw new Error("附件过大。单个文档最大 5 MB，图片最大 2 MB。");
    let binary: string;
    try {
      binary = atob(file.data);
    } catch {
      throw new Error(`${file.name} 编码无效。`);
    }
    const size = binary.length;
    total += size;
    if (
      size === 0 ||
      size > (images.has(mime) ? maxImageBytes : maxFileBytes) ||
      total > 8 * 1024 * 1024
    )
      throw new Error(
        "附件大小超出限制：每个文档最大 5 MB、图片最大 2 MB，单条消息共计不超过 8 MB。",
      );
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const name = file.name.replace(/[\r\n<>]/g, "_").slice(0, 120);
    if (textMime.has(mime)) {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      result.push({ name, mime, text: text.slice(0, 16000), size });
    } else if (mime === "application/pdf") {
      const pdf = await getDocumentProxy(bytes);
      try {
        if (pdf.numPages > 80)
          throw new Error(`${name} 超过 80 页，请拆分后上传。`);
        const { text } = await extractText(pdf, { mergePages: true });
        if (!text.trim())
          throw new Error(
            `${name} 未提取到文本；扫描版 PDF 目前需先进行 OCR。`,
          );
        result.push({ name, mime, text: text.slice(0, 16000), size });
      } finally {
        await pdf.loadingTask.destroy();
      }
    } else if (
      mime ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ) {
      const parsed = await mammoth.extractRawText({
        arrayBuffer: bytes.buffer,
      });
      if (!parsed.value.trim()) throw new Error(`${name} 中未提取到可读文本。`);
      result.push({ name, mime, text: parsed.value.slice(0, 16000), size });
    } else {
      result.push({
        name,
        mime,
        image: `data:${mime};base64,${file.data}`,
        size,
      });
    }
  }
  return result;
}
