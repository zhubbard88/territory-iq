'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  FileText,
  Loader2,
  Mic,
  Sparkles,
  Square,
  Trash2,
  Users,
} from 'lucide-react';
import { AccountNote, MedTechProduct, TerritoryHospital } from '@/lib/types';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface AccountNotesPanelProps {
  hospital: TerritoryHospital;
  product: MedTechProduct;
  notes: AccountNote[];
  onSaveNote: (note: AccountNote) => Promise<void> | void;
  onToggleActionItem: (noteId: string, actionIndex: number) => void;
  onDeleteNote: (noteId: string) => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatShortDate(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  } catch {
    return 'Just now';
  }
}

export default function AccountNotesPanel({
  hospital,
  product,
  notes,
  onSaveNote,
  onToggleActionItem,
  onDeleteNote,
}: AccountNotesPanelProps) {
  const [expanded, setExpanded] = useState<boolean>(true);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [durationSec, setDurationSec] = useState<number>(0);
  const [draftTranscript, setDraftTranscript] = useState<string>('');
  const [interimText, setInterimText] = useState<string>('');
  const [usedVoice, setUsedVoice] = useState<boolean>(false);
  const [isOrganizing, setIsOrganizing] = useState<boolean>(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [openRawId, setOpenRawId] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isRecordingRef = useRef<boolean>(false);
  const durationRef = useRef<number>(0);
  const finalTranscriptRef = useRef<string>('');

  // Stop recording cleanly if user switches to a different hospital
  useEffect(() => {
    if (isRecordingRef.current) {
      recognitionRef.current?.stop();
      isRecordingRef.current = false;
      setIsRecording(false);
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }
    setDraftTranscript('');
    setInterimText('');
    setVoiceError(null);
    setDurationSec(0);
    durationRef.current = 0;
    finalTranscriptRef.current = '';
    setUsedVoice(false);
  }, [hospital.ccn]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const organizeAndSave = async (rawText: string, viaVoice: boolean, sec: number) => {
    const cleaned = rawText.trim();
    if (cleaned.length < 3) {
      setVoiceError('Speak or type a quick note before organizing.');
      return;
    }
    setIsOrganizing(true);
    setVoiceError(null);
    try {
      const res = await fetch('/api/notes/organize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcript: cleaned,
          hospitalName: hospital.name,
          physicians: hospital.physicians.map(p => p.name),
          productName: product.name,
          recordedViaVoice: viaVoice,
          durationSec: viaVoice ? sec : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.organized) {
        setVoiceError(data.error || 'Could not organize note. Please try again.');
        return;
      }

      const newNote: AccountNote = {
        id: `note_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        datasetId: '',
        ccn: hospital.ccn,
        hospitalName: hospital.name,
        rawTranscript: cleaned,
        summary: data.summary,
        organized: data.organized,
        createdAtIso: new Date().toISOString(),
      };

      await onSaveNote(newNote);
      setDraftTranscript('');
      setInterimText('');
      finalTranscriptRef.current = '';
      setDurationSec(0);
      durationRef.current = 0;
      setUsedVoice(false);
    } catch {
      setVoiceError('Network issue while organizing note. Please try again.');
    } finally {
      setIsOrganizing(false);
    }
  };

  const startVoiceRecording = () => {
    setVoiceError(null);
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;

    if (!SpeechRec) {
      setVoiceError(
        'Live voice transcription requires Chrome, Safari, or Edge. You can also dictate using your device keyboard mic or type below and click Organize Note.'
      );
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = 'en-US';

      finalTranscriptRef.current = draftTranscript.trim();

      rec.onresult = (ev: SpeechRecognitionEventLike) => {
        let interim = '';
        let newlyFinal = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const res = ev.results[i];
          const piece = res[0]?.transcript || '';
          if (res.isFinal) {
            newlyFinal += `${piece.trim()} `;
          } else {
            interim += piece;
          }
        }
        if (newlyFinal) {
          finalTranscriptRef.current = `${finalTranscriptRef.current} ${newlyFinal}`.trim();
          setDraftTranscript(finalTranscriptRef.current);
        }
        setInterimText(interim.trim());
      };

      rec.onerror = (ev: { error?: string }) => {
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          setVoiceError('Microphone permission was denied. Allow mic access in your browser bar or type below.');
        } else if (ev.error !== 'no-speech' && ev.error !== 'aborted') {
          setVoiceError(`Voice capture paused (${ev.error || 'audio error'}). You can continue typing or retry.`);
        }
      };

      rec.onend = () => {
        if (isRecordingRef.current) {
          // Auto-restart on long pauses while rep is still speaking
          try {
            rec.start();
          } catch {
            isRecordingRef.current = false;
            setIsRecording(false);
          }
        }
      };

      recognitionRef.current = rec;
      isRecordingRef.current = true;
      setIsRecording(true);
      setUsedVoice(true);
      setExpanded(true);
      setDurationSec(0);
      durationRef.current = 0;

      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = setInterval(() => {
        durationRef.current += 1;
        setDurationSec(durationRef.current);
      }, 1000);

      rec.start();
    } catch {
      setVoiceError('Could not access microphone. Please check browser audio permissions.');
    }
  };

  const stopAndOrganize = () => {
    isRecordingRef.current = false;
    setIsRecording(false);
    recognitionRef.current?.stop();
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    const combined = `${finalTranscriptRef.current || draftTranscript} ${interimText}`.trim();
    setDraftTranscript(combined);
    setInterimText('');
    if (combined.length >= 3) {
      void organizeAndSave(combined, true, durationRef.current);
    }
  };

  const liveDisplayText = isRecording
    ? `${draftTranscript}${draftTranscript && interimText ? ' ' : ''}${interimText}`
    : draftTranscript;

  return (
    <section className="account-notes-card" aria-label="Account Notes and Voice Recorder">
      <div className="account-notes-header">
        <button
          type="button"
          className="account-notes-toggle"
          onClick={() => setExpanded(v => !v)}
        >
          <FileText size={14} color="var(--accent-blue)" />
          <span>Account Notes &amp; Voice Log</span>
          <span className="badge-pill tabular">{notes.length}</span>
          {expanded ? <ChevronUp size={14} color="var(--text-tertiary)" /> : <ChevronDown size={14} color="var(--text-tertiary)" />}
        </button>

        {!isRecording ? (
          <button
            type="button"
            id="btn-record-voice-note"
            className="btn-voice"
            onClick={startVoiceRecording}
            disabled={isOrganizing}
            title="Record a voice call summary — automatically transcribed and organized"
          >
            <Mic size={13} />
            Record Voice Note
          </button>
        ) : (
          <button
            type="button"
            id="btn-stop-voice-note"
            className="btn-voice recording"
            onClick={stopAndOrganize}
          >
            <span className="rec-pulse" aria-hidden="true" />
            <Square size={11} fill="currentColor" />
            Stop &amp; Organize · {formatDuration(durationSec)}
          </button>
        )}
      </div>

      {expanded && (
        <div className="account-notes-body">
          {/* Live Voice / Manual Capture Box */}
          <div className={`voice-composer${isRecording ? ' active' : ''}`}>
            <textarea
              rows={isRecording ? 3 : 2}
              value={liveDisplayText}
              onChange={e => {
                setDraftTranscript(e.target.value);
                finalTranscriptRef.current = e.target.value;
              }}
              placeholder={
                isRecording
                  ? 'Listening… speak naturally about physicians met, competitive intel, VAC status, and next steps.'
                  : `Record a voice debrief or type field notes for ${hospital.name} — TerritoryIQ automatically extracts key intel, stakeholders, objections & action items.`
              }
              className="voice-textarea"
              readOnly={isRecording}
            />
            <div className="voice-composer-footer">
              <span style={{ fontSize: 11.5, color: isRecording ? 'var(--accent-red)' : 'var(--text-tertiary)' }}>
                {isRecording
                  ? 'Recording live transcript… click Stop & Organize when done.'
                  : 'Auto-extracts Summary, Stakeholders, Competitive Intel, Objections & Next Steps.'}
              </span>
              <button
                type="button"
                id="btn-organize-account-note"
                className="btn-primary"
                style={{ padding: '6px 12px', fontSize: 12 }}
                disabled={isOrganizing || isRecording || draftTranscript.trim().length < 3}
                onClick={() => void organizeAndSave(draftTranscript, usedVoice, durationRef.current)}
              >
                {isOrganizing ? (
                  <>
                    <Loader2 size={12} className="spin" />
                    Organizing…
                  </>
                ) : (
                  <>
                    <Sparkles size={12} />
                    Organize &amp; Save
                  </>
                )}
              </button>
            </div>
          </div>

          {voiceError && (
            <div style={{ fontSize: 12, color: 'var(--accent-red)', background: 'rgba(220,38,38,0.08)', padding: '7px 10px', borderRadius: 10 }}>
              {voiceError}
            </div>
          )}

          {/* Saved Structured Account Notes */}
          {notes.length > 0 && (
            <div className="saved-notes-list">
              {notes.map(note => {
                const rawOpen = openRawId === note.id;
                const sentimentLabel =
                  note.organized.sentiment === 'positive'
                    ? 'Positive Momentum'
                    : note.organized.sentiment === 'attention'
                    ? 'Needs Attention'
                    : 'Field Update';

                return (
                  <article key={note.id} className="structured-note-card">
                    <div className="structured-note-top">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span className={`sentiment-pill ${note.organized.sentiment}`}>{sentimentLabel}</span>
                        {note.organized.recordedViaVoice && (
                          <span className="badge-pill own">
                            <Mic size={10} />
                            Voice{note.organized.durationSec ? ` · ${formatDuration(note.organized.durationSec)}` : ''}
                          </span>
                        )}
                        <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
                          {formatShortDate(note.createdAtIso)}
                        </span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <button
                          type="button"
                          className="btn-chip"
                          style={{ padding: '3px 8px', fontSize: 11 }}
                          onClick={() => setOpenRawId(rawOpen ? null : note.id)}
                        >
                          {rawOpen ? 'Hide Transcript' : 'Transcript'}
                        </button>
                        <button
                          type="button"
                          className="signout-btn"
                          onClick={() => onDeleteNote(note.id)}
                          title="Delete note"
                          aria-label="Delete account note"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>

                    {/* Executive Summary */}
                    <p className="note-summary">{note.summary}</p>

                    {/* Stakeholders Chips */}
                    {note.organized.stakeholders.length > 0 && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                        <Users size={11} color="var(--text-tertiary)" />
                        {note.organized.stakeholders.map((s, idx) => (
                          <span key={`${s}-${idx}`} className="badge-pill">
                            {s}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Organized Sections */}
                    {note.organized.keyIntel.length > 0 && (
                      <div className="note-section">
                        <div className="note-section-label">Key Clinical &amp; Competitive Intel</div>
                        <ul className="note-bullets">
                          {note.organized.keyIntel.map((item, i) => (
                            <li key={i}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {note.organized.objections.length > 0 && (
                      <div className="note-section">
                        <div className="note-section-label" style={{ color: 'var(--accent-amber)' }}>
                          <AlertTriangle size={11} />
                          Objections &amp; Barriers
                        </div>
                        <ul className="note-bullets">
                          {note.organized.objections.map((item, i) => (
                            <li key={i}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {note.organized.actionItems.length > 0 && (
                      <div className="note-section">
                        <div className="note-section-label" style={{ color: 'var(--accent-blue)' }}>
                          Next Steps &amp; Action Items
                        </div>
                        <div className="action-items-list">
                          {note.organized.actionItems.map((act, idx) => (
                            <button
                              key={idx}
                              type="button"
                              className={`action-item-row${act.done ? ' done' : ''}`}
                              onClick={() => onToggleActionItem(note.id, idx)}
                            >
                              {act.done ? (
                                <CheckCircle2 size={14} color="var(--accent-green)" style={{ flexShrink: 0 }} />
                              ) : (
                                <Circle size={14} color="var(--text-tertiary)" style={{ flexShrink: 0 }} />
                              )}
                              <span>{act.text}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {rawOpen && (
                      <div className="raw-transcript-box">
                        <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-tertiary)', marginBottom: 4 }}>
                          Raw Transcript
                        </div>
                        {note.rawTranscript}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
