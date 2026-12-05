const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001";

const request = async (path, options = {}) => {
  const response = await fetch(`${API_URL}/api/ai${path}`, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  });
  let data = {};
  try {
    data = await response.json();
  } catch {}
  if (!response.ok) throw new Error(data.message || "AI assistant request failed.");
  return data;
};

export const getAIConversations = () => request("/conversations");

export const createAIConversation = () =>
  request("/conversations", { method: "POST", body: "{}" });

export const getAIConversation = (id) =>
  request(`/conversations/${encodeURIComponent(id)}`);

export const clearAIConversation = (id) =>
  request(`/conversations/${encodeURIComponent(id)}`, { method: "DELETE" });

export const sendAIMessage = (conversationId, message) =>
  request("/chat", {
    method: "POST",
    body: JSON.stringify({ conversationId, message }),
  });
