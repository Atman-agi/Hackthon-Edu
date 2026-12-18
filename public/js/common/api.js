const key = "classcanvas-session";
export const sessionId = localStorage.getItem(key) || crypto.randomUUID();
localStorage.setItem(key, sessionId);
export async function request(path, data, id = sessionId) {
  const response = await fetch(`/api/${path}`, {
    cache: "no-store",
    headers: {
      "X-ClassCanvas-Session": id,
      ...(data ? { "Content-Type": "application/json" } : {}),
    },
    ...(data ? { method: "POST", body: JSON.stringify(data) } : {}),
  });
  if (!response.ok)
    throw new Error(
      (await response.json().catch(() => ({}))).error || "操作失败，请重试",
    );
  return response;
}
