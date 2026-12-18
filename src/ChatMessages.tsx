import { memo, useMemo, type RefObject } from 'react';
import { Coffee, Dice5, Hand, LogIn, Sparkles } from 'lucide-react';
import RollCard from './RollCard';

export type Message = {
  id: string;
  whisperTo?: { id: string; name: string };
  name: string;
  text: string;
  time: number;
  kind: "chat" | "roll" | "system" | "status";
  roll?: { sides: number; modifier: number; values: number[]; total: number };
  label?: string;
  mastery?: { name: string; note: string };
};

const MessageRow = memo(function MessageRow({ message }: { message: Message }) {
  const time = useMemo(() => new Date(message.time).toLocaleTimeString('id-ID', {
    hour: '2-digit', minute: '2-digit',
  }), [message.time]);
  return message.kind === "status" ? (
    <div className={`message-status${/berbicara$/.test(message.text) ? " hand" : /AFK/.test(message.text) ? " afk" : ""}`} key={message.id}>
      {/berbicara$/.test(message.text) ? <Hand size={14} /> : /AFK/.test(message.text) ? <Coffee size={14} /> : <LogIn size={14} />}
      <span>{message.text}</span>
      <time>{time}</time>
    </div>
  ) : (
    <div className={`message ${message.kind}${message.whisperTo ? " whisper" : ""}`} key={message.id}>
      <div className="message-avatar">
        {message.kind === "roll" ? (
          <Dice5 size={17} />
        ) : (
          message.name.charAt(0).toUpperCase()
        )}
      </div>
      <div className="message-body">
        <div className="message-meta">
          <strong>{message.name}</strong>
          <span>
            {time}
          </span>
        </div>
        {message.whisperTo && <div className="message-whisper-label">Whisper ke {message.whisperTo.name}</div>}
        {message.kind === "roll" && message.roll ? (
          <div className="message-text has-card">
            <RollCard roll={message.roll} text={message.text} label={message.label} mastery={message.mastery} />
          </div>
        ) : (
          <div className="message-text">
            {message.kind === "roll" && <Dice5 size={15} />}{" "}
            {message.text}
          </div>
        )}
      </div>
    </div>
  );
});

type Props = {
  messages: readonly Message[];
  pendingRollIds: readonly string[];
  endRef: RefObject<HTMLDivElement | null>;
};

const ChatMessages = memo(function ChatMessages({ messages, pendingRollIds, endRef }: Props) {
  return <div className="messages">
    {!messages.length && <div className="chat-intro">
      <div className="chat-intro-icon"><Sparkles size={21} /></div>
      <strong>Chat Room</strong>
    </div>}
    {messages.filter(message => !pendingRollIds.includes(message.id)).map(message =>
      <MessageRow key={message.id} message={message} />
    )}
    <div ref={endRef} />
  </div>;
});

export default ChatMessages;
