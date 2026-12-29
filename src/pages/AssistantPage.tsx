import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, Loader2, Plus, Send, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { formatDate } from '../lib/format';
import type { AiConversation, Language } from '../types';

const SUGGESTED = [
  'What are my total sales this month?',
  'Which products are selling best?',
  'What are my major expenses?',
  'Which invoices are unpaid?',
  'Give me marketing suggestions for my business.',
  'Summarize my business performance.',
];

export function AssistantPage() {
  const { t, language, toast } = useApp();
  const [conversations, setConversations] = useState<AiConversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [lastFailedMessage, setLastFailedMessage] = useState<string | null>(null);
  const [aiLang, setAiLang] = useState<Language>(language);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setAiLang(language);
  }, [language]);

  const loadConversations = useCallback(async () => {
    try {
      const list = await apiRequest<AiConversation[]>('/api/assistant/conversations');
      setConversations(list);
      if (list.length > 0 && !activeId) setActiveId(list[0].id);
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Failed to load conversations.');
    }
  }, [toast, activeId]);

  useEffect(() => {
    loadConversations();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const activeConv = conversations.find((c) => c.id === activeId) || null;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConv?.messages.length, sending]);

  const sendMessage = async (textToSend?: string) => {
    const content = (textToSend ?? input).trim();
    if (!content || sending) return;
    setInput('');
    setAiError(null);
    setLastFailedMessage(null);
    setSending(true);
    try {
      const updated = await apiRequest<AiConversation>('/api/assistant/chat', {
        method: 'POST',
        body: JSON.stringify({
          conversationId: activeId || undefined,
          message: content,
          language: aiLang,
        }),
      });
      setConversations((prev) => {
        const exists = prev.some((c) => c.id === updated.id);
        return exists
          ? [updated, ...prev.filter((c) => c.id !== updated.id)]
          : [updated, ...prev];
      });
      setActiveId(updated.id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Assistant request failed.';
      setAiError(msg);
      setLastFailedMessage(content);
      setInput(content);
      toast('error', msg);
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiRequest(`/api/assistant/conversations/${id}`, { method: 'DELETE' });
      const rest = conversations.filter((c) => c.id !== id);
      setConversations(rest);
      if (activeId === id) setActiveId(rest[0]?.id || null);
      toast('success', 'Conversation deleted.');
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Could not delete conversation.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">{t.modules.assistantTitle}</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{t.modules.assistantSub}</p>
        </div>
        <div className="flex items-center gap-2">
          <select value={aiLang} onChange={(e) => setAiLang(e.target.value as Language)} className="input-field rounded-lg px-2.5 py-2 text-xs">
            <option value="en">English</option>
            <option value="te">తెలుగు</option>
            <option value="hi">हिन्दी</option>
          </select>
          <button
            type="button"
            onClick={() => setActiveId(null)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" /> New Chat
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-5 min-h-[540px]">
        {/* History list */}
        <div className="lg:col-span-3 surface-card rounded-xl p-3 space-y-2 max-h-[600px] overflow-y-auto">
          <div className="px-2 py-1 text-xs font-semibold text-[var(--text-muted)]">Conversations</div>
          {conversations.length === 0 ? (
            <p className="px-2 py-4 text-xs text-[var(--text-muted)]">No conversations yet.</p>
          ) : (
            conversations.map((c) => (
              <div
                key={c.id}
                onClick={() => setActiveId(c.id)}
                className={`p-2.5 rounded-lg cursor-pointer flex items-center justify-between gap-2 ${
                  activeId === c.id ? 'bg-[var(--accent-primary)]/14' : 'hover:bg-[var(--bg-elevated)]'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium truncate">{c.title}</div>
                  <div className="text-[11px] text-[var(--text-muted)]">{formatDate(c.updatedAt)}</div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDelete(c.id);
                  }}
                  className="p-1 text-[var(--text-muted)] hover:text-[var(--semantic-danger)]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>

        {/* Chat window */}
        <div className="lg:col-span-9 surface-card rounded-xl flex flex-col max-h-[620px] min-h-[520px]">
          <div className="px-5 py-3 border-b border-[var(--border-subtle)] text-xs text-[var(--text-muted)] flex items-center justify-between">
            <span>Grounded in your verified business workspace metrics only</span>
            <span>{t.aiGeneratedNote.split('.')[0]}</span>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {!activeConv || activeConv.messages.length === 0 ? (
              <div className="py-8 max-w-xl mx-auto text-center space-y-5">
                <div className="w-12 h-12 rounded-2xl bg-[var(--accent-primary)]/15 text-[var(--accent-primary)] flex items-center justify-center mx-auto">
                  <Bot className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-semibold">Ask about your business</h2>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Answers use real sales, collected payments, expenses, stock, and unpaid invoices from your account.
                  </p>
                </div>
                <div className="grid sm:grid-cols-2 gap-2 text-left">
                  {SUGGESTED.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendMessage(q)}
                      className="p-3 rounded-lg border border-[var(--border-subtle)] hover:border-[var(--accent-primary)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              activeConv.messages.map((msg) => (
                <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'bg-[var(--accent-primary)] text-white'
                        : 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
                    }`}
                  >
                    {msg.content}
                    {msg.role === 'assistant' && (
                      <div className="mt-2 pt-2 border-t border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                        AI-generated response · Referenced verified workspace records
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
            {sending && (
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                <Loader2 className="w-4 h-4 animate-spin" /> Reviewing your business records...
              </div>
            )}
            {aiError && (
              <div role="alert" className="rounded-xl border border-[#F06474]/35 bg-[#F06474]/10 px-4 py-3 text-xs text-[#F06474] flex flex-wrap items-center justify-between gap-3">
                <span>{aiError}</span>
                {lastFailedMessage && (
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => sendMessage(lastFailedMessage)}
                    className="px-3 py-1.5 rounded-lg bg-[#D64556] text-white font-semibold hover:bg-[#bf3948]"
                  >
                    {t.system.retry}
                  </button>
                )}
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="p-4 border-t border-[var(--border-subtle)] flex gap-2"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about sales, unpaid invoices, top products, or growth ideas..."
              className="input-field flex-1 rounded-lg px-3.5 py-2.5 text-sm"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-50 text-white text-sm font-medium"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
