/**
 * A pop-up question with the agent's recommended answer, other choices, and "Other" where the person types their
 * own. `askChoice` opens it and resolves with the choice (or undefined when the person closes it), so any flow can
 * stop, ask, and continue with the answer.
 */
import { useState } from "react";
import { create } from "zustand";
import { Modal } from "./common.tsx";

export interface ChoiceOption {
  id: string;
  label: string;
  detail?: string;
  recommended?: boolean;
}
export interface ChoiceQuestion {
  title: string;
  body?: string;
  options: ChoiceOption[];
  /** Adds an "Other" choice with a text box; its answer comes back as { id: "other", text }. */
  other?: { label: string; placeholder?: string };
  confirm?: string;
}
export interface ChoiceAnswer {
  id: string;
  text?: string;
}

interface ChoiceState {
  question?: ChoiceQuestion;
  resolve?: (answer: ChoiceAnswer | undefined) => void;
}
const useChoice = create<ChoiceState>(() => ({}));

/** Shows the pop-up and waits for the person. Only one question is open at a time; a new one closes the old. */
export function askChoice(question: ChoiceQuestion): Promise<ChoiceAnswer | undefined> {
  useChoice.getState().resolve?.(undefined);
  return new Promise((resolve) => useChoice.setState({ question, resolve }));
}

function close(answer: ChoiceAnswer | undefined) {
  const { resolve } = useChoice.getState();
  useChoice.setState({ question: undefined, resolve: undefined });
  resolve?.(answer);
}

export function ChoicePopup() {
  const question = useChoice((s) => s.question);
  if (!question) return null;
  return <ChoiceBody key={question.title} question={question} />;
}

function ChoiceBody({ question }: { question: ChoiceQuestion }) {
  const first = question.options.find((o) => o.recommended) ?? question.options[0];
  const [picked, setPicked] = useState(first?.id ?? "other");
  const [text, setText] = useState("");
  const ready = picked !== "other" || text.trim().length > 0;
  return (
    <Modal title={question.title} onClose={() => close(undefined)} testId="choice-popup">
      {question.body && <p className="choice-body">{question.body}</p>}
      <div className="choice-options" role="radiogroup" aria-label={question.title}>
        {question.options.map((o) => (
          <label key={o.id} className={`choice-option${picked === o.id ? " on" : ""}`} data-testid={`choice-${o.id}`}>
            <input type="radio" name="choice" checked={picked === o.id} onChange={() => setPicked(o.id)} />
            <span>
              <strong>{o.label}</strong>
              {o.recommended && <span className="choice-recommended">Recommended</span>}
              {o.detail && <small>{o.detail}</small>}
            </span>
          </label>
        ))}
        {question.other && (
          <label className={`choice-option${picked === "other" ? " on" : ""}`} data-testid="choice-other">
            <input type="radio" name="choice" checked={picked === "other"} onChange={() => setPicked("other")} />
            <span>
              <strong>{question.other.label}</strong>
              {picked === "other" && <textarea autoFocus rows={4} maxLength={2000} value={text} placeholder={question.other.placeholder} onChange={(e) => setText(e.target.value)} data-testid="choice-other-text" />}
            </span>
          </label>
        )}
      </div>
      <div className="row-actions">
        <button className="btn primary" data-testid="choice-confirm" disabled={!ready} onClick={() => close(picked === "other" ? { id: "other", text: text.trim() } : { id: picked })}>
          {question.confirm ?? "Continue"}
        </button>
        <button className="btn" onClick={() => close(undefined)}>Cancel</button>
      </div>
    </Modal>
  );
}
