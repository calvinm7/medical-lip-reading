"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import HoldButton from "@/components/HoldButton";
import LangToggle from "@/components/LangToggle";
import Board from "@/components/Board";
import DemoBadge from "@/components/DemoBadge";
import Menu, { MenuItem } from "@/components/Menu";
import ModeToggle, { type Mode } from "@/components/ModeToggle";
import PhrasesSheet from "@/components/PhrasesSheet";
import Transcript from "@/components/Transcript";
import Viewfinder from "@/components/Viewfinder";
import { fetchDemoMode } from "@/lib/capture/client";
import { createCaptureEngine } from "@/lib/capture/engine";
import type {
  CaptureEngine,
  CaptureState,
  Utterance,
} from "@/lib/capture/types";
import { detectUiLang, strings, type Lang } from "@/lib/i18n";
import { cycleThemePref, getThemePref, setThemePref, type ThemePref } from "@/lib/theme";
import { speak } from "@/lib/tts";

export default function Home() {
  const [uiLang, setUiLang] = useState<Lang>("en");
  const [patientLang, setPatientLang] = useState<Lang>("en");
  const [state, setState] = useState<CaptureState>("searching");
  const [started, setStarted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [warming, setWarming] = useState(false);
  const [starting, setStarting] = useState(false);
  const [utterances, setUtterances] = useState<Utterance[]>([]);
  const [themePref, setTheme] = useState<ThemePref>("auto");
  const [aboutOpen, setAboutOpen] = useState(false);
  const [phrasesOpen, setPhrasesOpen] = useState(false);
  const [holding, setHolding] = useState(false);
  const [mode, setMode] = useState<Mode>("camera");
  const [demo, setDemo] = useState(false);
  const [facing, setFacing] = useState<"user" | "environment">("environment");
  const [, setTick] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const engineRef = useRef<CaptureEngine | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const t = strings[uiLang];

  /* Browser-only preferences are applied after mount so the first
     client render matches the server-rendered markup. */
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    const lang = detectUiLang();
    setUiLang(lang);
    document.documentElement.lang = lang;
    setTheme(getThemePref());
    const savedPatientLang = localStorage.getItem("patientLang");
    setPatientLang(
      savedPatientLang === "es" || savedPatientLang === "en"
        ? savedPatientLang
        : lang,
    );
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  /* The server owns the answer, so the badge cannot claim a live
     decoder the deployment does not have. */
  useEffect(() => {
    void fetchDemoMode()
      .then(setDemo)
      .catch(() => {});
  }, []);

  /* Relative timestamps refresh twice a minute. */
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => () => engineRef.current?.stop(), []);

  /* A cold inference host can take half a minute on the first
     decode; past 8 seconds the wait gets one honest line. */
  useEffect(() => {
    if (state !== "decoding" || utterances.length > 0) return;
    const id = setTimeout(() => setWarming(true), 8000);
    return () => {
      clearTimeout(id);
      setWarming(false);
    };
  }, [state, utterances.length]);

  const handleStart = useCallback(async () => {
    if (starting) return;
    setStarting(true);
    setError(null);
    let engine = engineRef.current;
    if (!engine) {
      engine = createCaptureEngine();
      engineRef.current = engine;
      engine.on("state", setState);
      engine.on("utterance", (u) => {
        /* A scripted reading turns the badge on itself, in the
           same render that shows the text. The status call above
           is only a head start: if it failed, this still cannot
           put demo words on screen unlabelled. */
        if (u.demo) setDemo(true);
        setUtterances((prev) => [u, ...prev]);
      });
      engine.on("error", (code) => {
        const s = strings[detectUiLang()];
        if (code === "camera-denied" || code === "camera-failed" || code === "camera-lost") {
          setError(
            code === "camera-denied"
              ? s.cameraDenied
              : code === "camera-lost"
                ? s.cameraLost
                : s.cameraFailed,
          );
          setStarted(false);
          return;
        }
        /* Transient problems must not cover the live camera. */
        setNotice(
          code === "offline"
            ? s.offline
            : code === "too-short"
              ? s.tooShort
              : s.decodeFailed,
        );
        if (noticeTimer.current) clearTimeout(noticeTimer.current);
        noticeTimer.current = setTimeout(() => setNotice(null), 5000);
      });
    }
    engine.setLang(patientLang);
    try {
      await engine.start(videoRef.current!);
      setStarted(true);
    } catch (e) {
      const denied = e instanceof DOMException && e.name === "NotAllowedError";
      setError(denied ? t.cameraDenied : t.cameraFailed);
    } finally {
      setStarting(false);
    }
  }, [patientLang, starting, t]);

  const handleFlip = useCallback(async () => {
    const f = await engineRef.current?.switchCamera();
    if (f) setFacing(f);
  }, []);

  const handleBoardSay = useCallback(
    (text: string) => {
      speak(text, patientLang);
      const id =
        typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      setUtterances((prev) => [
        {
          id,
          text,
          raw: "board",
          alternates: [],
          uncertain: false,
          lang: patientLang,
          at: Date.now(),
        },
        ...prev,
      ]);
    },
    [patientLang],
  );

  const handleHoldStart = useCallback(() => {
    if (!started) return;
    setHolding(true);
    engineRef.current?.beginUtterance();
  }, [started]);

  const handleHoldEnd = useCallback(() => {
    setHolding(false);
    engineRef.current?.endUtterance();
  }, []);

  const handleLangChange = useCallback((l: Lang) => {
    setPatientLang(l);
    localStorage.setItem("patientLang", l);
    engineRef.current?.setLang(l);
  }, []);

  const handlePickAlternate = useCallback((id: string, alt: string) => {
    setUtterances((prev) =>
      prev.map((u) =>
        u.id === id
          ? {
              ...u,
              text: alt,
              alternates: [u.text, ...(u.alternates ?? [])].filter(
                (a) => a !== alt,
              ),
            }
          : u,
      ),
    );
  }, []);

  const timeLabel = useCallback(
    (at: number) => {
      const mins = Math.floor((Date.now() - at) / 60_000);
      return mins < 1 ? t.justNow : t.minutesAgo(mins);
    },
    [t],
  );

  const stateLabels: Record<CaptureState, string> = {
    searching: t.stateSearching,
    ready: t.stateReady,
    reading: t.stateReading,
    decoding: t.stateDecoding,
  };

  return (
    <div
      className="mx-auto flex h-dvh w-full max-w-[520px] flex-col"
      style={{ background: "var(--canvas)" }}
    >
      <header
        className="flex items-center justify-between gap-2 pl-4 pr-2"
        style={{
          paddingTop: "calc(var(--safe-top) + 6px)",
          paddingBottom: 6,
          borderBottom: "1px solid var(--hairline)",
        }}
      >
        <span
          className="text-[15px] font-semibold tracking-[-0.01em]"
          style={{ color: "var(--ink)" }}
        >
          {t.appName}
        </span>
        <div className="flex items-center gap-1">
          {demo && (
            <DemoBadge label={t.demo} onClick={() => setAboutOpen(true)} />
          )}
          <LangToggle
            value={patientLang}
            onChange={handleLangChange}
            label={t.patientLang}
            optionLabels={{ en: t.langEnFull, es: t.langEsFull }}
          />
          <Menu ariaLabel={t.about}>
            <MenuItem label={t.phrases} onClick={() => setPhrasesOpen(true)} />
            <MenuItem
              label={t.theme}
              detail={
                themePref === "auto"
                  ? t.themeAuto
                  : themePref === "light"
                    ? t.themeLight
                    : t.themeDark
              }
              onClick={() => {
                const next = cycleThemePref(themePref);
                setTheme(next);
                setThemePref(next);
              }}
            />
            <MenuItem label={t.about} onClick={() => setAboutOpen(true)} />
            <MenuItem
              label={t.clear}
              danger
              onClick={() => setUtterances([])}
            />
          </Menu>
        </div>
      </header>

      <main
        className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4"
        style={{ paddingBottom: "calc(var(--safe-bottom) + 16px)" }}
      >
        {demo && (
          <p
            className="px-1 pt-3 text-[13px] font-semibold"
            style={{ color: "var(--danger)" }}
          >
            {t.demoBanner}
          </p>
        )}
        <div className="pt-3">
          <ModeToggle
            value={mode}
            onChange={setMode}
            labels={{ camera: t.modeCamera, board: t.modeBoard }}
          />
        </div>
        {mode === "board" ? (
          <Board
            lang={patientLang}
            recent={utterances.slice(0, 6).map((u) => u.text)}
            backLabel={t.back}
            suggestedLabel={t.suggested}
            typeHereLabel={t.typeHere}
            sayLabel={t.say}
            onSay={handleBoardSay}
          />
        ) : (
          <>
        <div className="pt-3">
          <Viewfinder
            videoRef={videoRef}
            started={started}
            starting={starting}
            state={state}
            statusLabel={stateLabels[state]}
            error={error}
            mirrored={facing === "user"}
            flipLabel={t.flipCamera}
            onFlip={handleFlip}
            onStart={handleStart}
            startLabel={t.startCamera}
            hint={t.cameraHint}
          />
        </div>
        {started && !error && (
          <div className="pt-3">
            <HoldButton
              label={t.holdToRead}
              held={holding}
              disabled={!started}
              onHoldStart={handleHoldStart}
              onHoldEnd={handleHoldEnd}
            />
          </div>
        )}
        {(warming || notice) && (
          <p
            aria-live="polite"
            className="px-1 pt-2 text-[13px]"
            style={{ color: "var(--ink-2)" }}
          >
            {warming ? t.warmingUp : notice}
          </p>
        )}
        <Transcript
          utterances={utterances}
          uncertainLabel={t.uncertain}
          emptyLabel={t.emptyTranscript}
          speakLabel={t.speak}
          timeLabel={timeLabel}
          onSpeak={(u) => speak(u.text, u.lang)}
          onPickAlternate={handlePickAlternate}
        />
          </>
        )}
      </main>

      <PhrasesSheet
        open={phrasesOpen}
        title={t.phrases}
        hint={t.phrasesHint}
        closeLabel={t.close}
        patientLang={patientLang}
        uiLang={uiLang}
        categoryLabels={t.categoryLabels}
        onSpeak={(text) => speak(text, patientLang)}
        onClose={() => setPhrasesOpen(false)}
      />

      {aboutOpen && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center px-8"
          style={{ background: "var(--scrim)" }}
          onClick={() => setAboutOpen(false)}
        >
          <div
            className="w-full max-w-[320px] p-5"
            style={{
              background: "var(--surface)",
              borderRadius: "var(--radius-lg)",
              boxShadow: "var(--shadow-lg)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <p
              className="text-[15px] font-semibold"
              style={{ color: "var(--ink)" }}
            >
              {t.appName}
            </p>
            <p className="mt-2 text-[14px] leading-snug" style={{ color: "var(--ink-2)" }}>
              {t.aboutWhat}
            </p>
            <p className="mt-1.5 text-[14px] leading-snug" style={{ color: "var(--ink-2)" }}>
              {t.aboutPrivacy}
            </p>
            {demo && (
              <p
                className="mt-1.5 text-[14px] leading-snug"
                style={{ color: "var(--ink-2)" }}
              >
                {t.aboutDemo}
              </p>
            )}
            <button
              onClick={() => setAboutOpen(false)}
              className="mt-4 h-[44px] w-full rounded-[var(--radius-sm)] text-[14px] font-medium"
              style={{ background: "var(--surface-2)", color: "var(--ink)" }}
            >
              {t.ok}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
