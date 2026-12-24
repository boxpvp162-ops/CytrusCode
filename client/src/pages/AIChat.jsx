import { useRef, useState } from 'react';
import { MessageCircle, Send, Bot, User, Sparkles, Loader2, Trash2 } from 'lucide-react';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';

function renderMarkdown(text) {
  // Proste renderowanie: bloki kodu ``` i tekst z nowymi liniami
  const parts = [];
  const codeRe = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match;
  let key = 0;
  while ((match = codeRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(<span key={`t-${key++}`}>{text.slice(lastIndex, match.index)}</span>);
    }
    parts.push(
      <pre key={`c-${key++}`} className="chat-code">
        <code>{match[2].replace(/\n$/, '')}</code>
      </pre>
    );
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) {
    parts.push(<span key={`t-${key++}`}>{text.slice(lastIndex)}</span>);
  }
  return parts.length ? parts : text;
}

export default function AIChat({ config }) {
  const toast = useToast();
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef(null);
  const inputRef = useRef(null);

  const scrollToBottom = () => {
    setTimeout(() => {
      if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }, 50);
  };

  const send = async () => {
    const text = input.trim();
    if (!text || loading) return;
    const userMsg = { role: 'user', content: text };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);
    scrollToBottom();
    try {
      const data = await api('/ai/chat', {
        method: 'POST',
        body: { message: text, history: messages }
      });
      const reply = { role: 'assistant', content: data.reply };
      setMessages([...nextHistory, reply]);
    } catch (e) {
      toast.push(e.message || 'Błąd AI.', 'error');
      setMessages(nextHistory);
    } finally {
      setLoading(false);
      scrollToBottom();
      inputRef.current?.focus();
    }
  };

  const clear = () => {
    setMessages([]);
    toast.push('Historia czatu wyczyszczona.', 'success');
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  return (
    <div className="chat-shell">
      <div className="chat-head">
        <div className="chat-head-info">
          <span className="chat-avatar bot"><Bot size={18} /></span>
          <div>
            <strong>Asystent serwera Minecraft</strong>
            <small>Pomoc z konfiguracją, pluginami, błędami i optymalizacją.</small>
          </div>
        </div>
        <div className="chat-head-actions">
          <span className={`topbar-ai ${config?.ai?.configured ? 'ok' : 'bad'}`}>
            <i /> {config?.ai?.configured ? config.ai.model : 'AI nieskonfigurowane'}
          </span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={clear} disabled={messages.length === 0}>
            <Trash2 size={14} /> Wyczyść
          </button>
        </div>
      </div>

      <div className="chat-messages" ref={scrollRef}>
        {messages.length === 0 && (
          <div className="chat-empty">
            <Sparkles size={32} />
            <h3>Zapytaj o swój serwer</h3>
            <p>Np. „Jak ustawić view-distance dla Paper 1.21?”, „Dlaczego plugin wyrzuca NoSuchMethodError?”, „Napisz config.yml dla LuckPerms”.</p>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`chat-msg ${m.role}`}>
            <span className="chat-avatar">{m.role === 'assistant' ? <Bot size={16} /> : <User size={16} />}</span>
            <div className="chat-bubble">
              {m.role === 'assistant' ? renderMarkdown(m.content) : m.content}
            </div>
          </div>
        ))}
        {loading && (
          <div className="chat-msg assistant">
            <span className="chat-avatar"><Bot size={16} /></span>
            <div className="chat-bubble chat-typing">
              <Loader2 size={16} className="spin" /> Myślę…
            </div>
          </div>
        )}
      </div>

      <div className="chat-input-bar">
        <textarea
          ref={inputRef}
          className="chat-input"
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Napisz pytanie o serwer Minecraft… (Enter = wyślij, Shift+Enter = nowa linia)"
          maxLength={4000}
          disabled={loading}
        />
        <button type="button" className="btn btn-primary chat-send" onClick={send} disabled={loading || !input.trim()}>
          <Send size={16} /> Wyślij
        </button>
      </div>
    </div>
  );
}
