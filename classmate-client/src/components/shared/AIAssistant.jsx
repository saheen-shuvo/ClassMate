"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bot, MessageSquare, Plus, Send, Sparkles, Trash2 } from "lucide-react";
import {
  clearAIConversation,
  createAIConversation,
  getAIConversation,
  getAIConversations,
  sendAIMessage,
} from "@/lib/aiAssistant";

const formatDate = (value) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime())
    ? date.toLocaleDateString(undefined, { month: "short", day: "numeric" })
    : "";
};

export default function AIAssistant({ role }) {
  const [conversations, setConversations] = useState([]);
  const [conversationId, setConversationId] = useState("");
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [error, setError] = useState("");
  const endOfMessagesRef = useRef(null);

  const openConversation = useCallback(async (id) => {
    setError("");
    setHistoryLoading(true);
    try {
      const conversation = await getAIConversation(id);
      setConversationId(conversation.id);
      setMessages(conversation.messages || []);
    } catch (requestError) {
      setError(requestError.message || "Could not load this conversation.");
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  const startConversation = useCallback(async () => {
    setError("");
    try {
      const result = await createAIConversation();
      const conversation = result.conversation;
      setConversations((items) => [conversation, ...items]);
      setConversationId(conversation.id);
      setMessages([]);
      return conversation.id;
    } catch (requestError) {
      setError(requestError.message || "Could not start a conversation.");
      return "";
    }
  }, []);

  useEffect(() => {
    let active = true;
    const initialize = async () => {
      try {
        const items = await getAIConversations();
        if (!active) return;
        setConversations(items);
        if (items.length) {
          await openConversation(items[0].id);
        } else {
          await startConversation();
        }
      } catch (requestError) {
        if (active) setError(requestError.message || "Could not load conversations.");
      } finally {
        if (active) setHistoryLoading(false);
      }
    };
    void initialize();
    return () => { active = false; };
  }, [openConversation, startConversation]);

  useEffect(() => {
    endOfMessagesRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const handleClear = async () => {
    if (!conversationId) return;
    setError("");
    try {
      await clearAIConversation(conversationId);
      setConversations((items) => items.filter((item) => item.id !== conversationId));
      setConversationId("");
      setMessages([]);
      await startConversation();
    } catch (requestError) {
      setError(requestError.message || "Could not clear this conversation.");
    }
  };

  const handleSend = async (event) => {
    event.preventDefault();
    const message = input.trim();
    if (!message || loading) return;
    setError("");
    setInput("");
    setLoading(true);
    try {
      const activeId = conversationId || await startConversation();
      if (!activeId) {
        setInput(message);
        return;
      }
      const optimisticMessage = { role: "user", content: message, createdAt: new Date().toISOString() };
      setMessages((items) => [...items, optimisticMessage]);
      const result = await sendAIMessage(activeId, message);
      setMessages((items) => [...items, result.message]);
      setConversations((items) => items.map((item) =>
        item.id === activeId
          ? {
              ...item,
              title: item.title === "New conversation" ? message.slice(0, 80) : item.title,
              updatedAt: new Date().toISOString(),
            }
          : item,
      ).sort((left, right) => new Date(right.updatedAt) - new Date(left.updatedAt)));
    } catch (requestError) {
      setError(requestError.message || "The assistant could not answer.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="grid min-h-[620px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside className="border-b border-slate-200 bg-slate-50 p-4 lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Your conversations</h2>
            <p className="mt-1 text-[11px] text-slate-500">Private to your account</p>
          </div>
          <button
            type="button"
            onClick={() => void startConversation()}
            disabled={loading || historyLoading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-2.5 py-2 text-[11px] font-bold text-white hover:bg-blue-700"
          >
            <Plus size={14} /> New
          </button>
        </div>
        <div className="mt-4 flex max-h-40 gap-2 overflow-x-auto lg:max-h-[470px] lg:flex-col lg:overflow-y-auto lg:overflow-x-hidden">
          {conversations.map((conversation) => (
            <button
              key={conversation.id}
              type="button"
              onClick={() => void openConversation(conversation.id)}
              disabled={loading || historyLoading}
              className={`min-w-44 rounded-xl border p-3 text-left transition lg:min-w-0 ${
                conversation.id === conversationId
                  ? "border-blue-200 bg-blue-50"
                  : "border-transparent bg-white hover:border-slate-200"
              }`}
            >
              <span className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <MessageSquare size={14} className="shrink-0 text-blue-600" />
                <span className="truncate">{conversation.title || "New conversation"}</span>
              </span>
              <span className="mt-1 block pl-5 text-[10px] text-slate-400">
                {formatDate(conversation.updatedAt)}
              </span>
            </button>
          ))}
          {!historyLoading && conversations.length === 0 && (
            <p className="py-4 text-xs text-slate-400">No conversations yet.</p>
          )}
        </div>
      </aside>

      <div className="flex min-h-[560px] min-w-0 flex-col">
        <header className="flex items-center justify-between border-b border-slate-100 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
              <Bot size={19} />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">AI Assistant</h2>
              <p className="text-[11px] text-slate-500">
                {role === "faculty" ? "Teaching and course support" : "Academic learning support"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleClear()}
            disabled={!conversationId || loading || historyLoading}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-[11px] font-semibold text-slate-500 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40"
          >
            <Trash2 size={14} /> Clear
          </button>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
          {historyLoading ? (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="h-2 w-2 animate-pulse rounded-full bg-blue-500" />
              Loading conversation...
            </div>
          ) : messages.length === 0 ? (
            <div className="mx-auto mt-10 max-w-md text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-700">
                <Sparkles size={22} />
              </span>
              <h3 className="mt-4 text-base font-bold text-slate-900">What would you like to learn?</h3>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                Ask about a course topic, a programming concept, or quiz preparation.
              </p>
            </div>
          ) : messages.map((message, index) => (
            <article
              key={`${message.createdAt || "message"}-${index}`}
              className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div className={`max-w-[90%] rounded-2xl px-4 py-3 sm:max-w-[82%] ${
                message.role === "user"
                  ? "rounded-br-md bg-blue-600 text-white"
                  : "rounded-bl-md border border-slate-200 bg-slate-50 text-slate-700"
              }`}>
                <p className="whitespace-pre-wrap break-words text-sm leading-6">{message.content}</p>
                {message.role === "assistant" && (
                  message.sources?.length ? (
                    <div className="mt-3 border-t border-slate-200 pt-2">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">ClassMate material</p>
                      <ul className="mt-1 space-y-1">
                        {message.sources.map((source, sourceIndex) => (
                          <li key={`${source.name}-${sourceIndex}`} className="text-[11px] text-blue-700">
                            {source.name}{source.course ? ` · ${source.course}` : ""}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <p className="mt-2 border-t border-slate-200 pt-2 text-[10px] text-slate-400">
                      General knowledge · no matching authorized ClassMate material found
                    </p>
                  )
                )}
              </div>
            </article>
          ))}
          {loading && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="flex gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3">
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-blue-500 [animation-delay:-0.2s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-blue-500 [animation-delay:-0.1s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-blue-500" />
              </span>
              Thinking...
            </div>
          )}
          <div ref={endOfMessagesRef} />
        </div>

        <div className="border-t border-slate-100 p-3 sm:p-4">
          {error && (
            <p role="alert" className="mb-3 rounded-lg border border-rose-100 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </p>
          )}
          <form onSubmit={handleSend} className="flex items-end gap-2 rounded-xl border border-slate-200 bg-white p-2 focus-within:border-blue-300">
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              disabled={historyLoading || loading}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
              maxLength={4000}
              rows={2}
              placeholder="Ask an academic question..."
              aria-label="Message the AI Assistant"
              className="max-h-36 min-h-11 flex-1 resize-y bg-transparent px-2 py-2 text-sm text-slate-700 outline-none placeholder:text-slate-400"
            />
            <button
              type="submit"
              disabled={!input.trim() || loading || historyLoading}
              className="mb-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Send message"
            >
              <Send size={17} />
            </button>
          </form>
          <p className="mt-2 px-1 text-[10px] text-slate-400">
            ClassMate material is retrieved only from courses you are authorized to access.
          </p>
        </div>
      </div>
    </section>
  );
}
