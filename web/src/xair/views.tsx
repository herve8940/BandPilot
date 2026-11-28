import {FxRackCatalog} from "../FxRackCatalog";
import {useAirStrips} from './model-strips';
import {MeterDisplaySettings} from './meter-preferences';
import {OutputEqMode,OutputGraphicEq} from './OutputGraphicEq';
import {useEqSpectrum} from '../expert/EqSpectrum';
import {GainReduction} from '../expert/GainReduction';
import {tx, getLocale} from "../i18n";
import {useMixerModel} from '../MixerModel';
import { useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import {
  clamp01, dbToFader, EQ_TYPES, faderToDb, formatDb, formatHz, formatMs, lin, linInv, logInv, logMap, qFromWire, qToWire, RATIOS, stripColor,
} from "../xairMath";
import { FX_INFO } from "../xairHelp";
import {FxSlotLaunch} from "../FxSlotLaunch";
import { FxConsole } from "../FxConsole";
import {
  compCurve, eqResponse, Fader, gateCurve, Knob, Meter, num, pad, Radio, readEq, Select, Toggle, transferPoints, VBar,
  type SetFn, type Value, type Values,
} from "./controls";
import { BUSES, FXSENDS, gainControl, INPUTS, isInput, layerMaster, stripName, type Strip } from "./strips";

export type Tab = "mixer" | "channel" | "input" | "gate" | "eq" | "comp" | "sends" | "main" | "fx" | "routing" | "meter";
export interface ViewProps {
  strip: Strip; values: Values; set: SetFn; canWrite: boolean;
  confirmed: (values: Record<string, Value>, question: string) => Promise<boolean>;
  open: (strip: Strip, tab: Tab) => void;
}

// ---------- shared small pieces ----------
const BUS_TINT = ["#ec4899", "#ec4899", "#22d3ee", "#22d3ee", "#f8fafc", "#64748b"];
export const tapNames = ["Input", "Pre EQ", "Post EQ", "Pre Fader", "Post Fader", "Sub Group"];
const scaleDb = (lo: number, hi: number, marks: number[]) => marks.map(m => [linInv(m, lo, hi), String(m)] as [number, string]);
const freqScale = (lo: number, hi: number, marks: number[]) => marks.map(m => [logInv(m, lo, hi), formatHz(m)] as [number, string]);
const timeScale = (lo: number, hi: number, marks: number[]) => marks.map(m => [logInv(m, lo, hi), String(m)] as [number, string]);

function Block({ title, children, onTitle, className = "" }: { title: string; children: ReactNode; onTitle?: () => void; className?: string }) {
  return <section className={`xm-block ${className}`}>
    {onTitle ? <button type="button" className="xm-block-title link" onClick={onTitle} title={tx("Ouvrir le réglage détaillé")}>{tx(title)} ›</button> : <h4 className="xm-block-title">{tx(title)}</h4>}
    {tx(children)}
  </section>;
}
export function NotAvailable({ children }: { children: ReactNode }) { return <p className="xm-na">{tx(children)}</p>; }

function Thumb({ points, fill, active, onClick, label, zero }: { points: string; fill?: string; active: boolean; onClick?: () => void; label: string; zero?: number }) {
  return <button type="button" className={active ? "xm-thumb on" : "xm-thumb"} onClick={onClick} aria-label={tx(label)} title={tx(label)}>
    <svg viewBox="0 0 60 40" preserveAspectRatio="none">
      {zero !== undefined && <line x1="0" x2="60" y1={zero} y2={zero} className="xm-thumb-zero" />}
      {fill && <polygon points={fill} className="xm-thumb-fill" />}
      <polyline points={points} />
    </svg>
  </button>;
}
function eqThumb(values: Values, strip: Strip, w = 60, h = 40) {
  const bands = readEq(values, strip.prefix, strip.kind === "bus" || strip.kind === "lr" ? 6 : 4);
  const eqOn = num(values, `${strip.prefix}/eq/on`, 1) === 1;
  const hpf = strip.kind === "ch" && num(values, `${strip.prefix}/preamp/hpon`) === 1 ? logMap(num(values, `${strip.prefix}/preamp/hpf`), 20, 400) : undefined;
  const pts = Array.from({ length: 41 }, (_, i) => { const f = logMap(i / 40, 20, 20000); const db = Math.max(-18, Math.min(18, eqResponse(bands, f, eqOn, hpf))); return `${(i / 40 * w).toFixed(1)},${(h / 2 - db / 18 * h / 2).toFixed(1)}`; }).join(" ");
  return { points: pts, fill: `0,${h / 2} ${pts} ${w},${h / 2}`, active: eqOn };
}
function gateThumb(values: Values, prefix: string) {
  const f = gateCurve(lin(num(values, `${prefix}/gate/thr`), -80, 0), lin(num(values, `${prefix}/gate/range`, 1), 3, 60), num(values, `${prefix}/gate/mode`));
  return { points: transferPoints(f, 60, 40), active: num(values, `${prefix}/gate/on`) === 1 };
}
function compThumb(values: Values, prefix: string) {
  const f = compCurve(lin(num(values, `${prefix}/dyn/thr`, 1), -60, 0), num(values, `${prefix}/dyn/ratio`, 6), lin(num(values, `${prefix}/dyn/knee`), 0, 5), lin(num(values, `${prefix}/dyn/mgain`), 0, 24), num(values, `${prefix}/dyn/mode`) === 1);
  return { points: transferPoints(f, 60, 40, -60, 0), active: num(values, `${prefix}/dyn/on`) === 1 };
}

/** Horizontal send bar (drag to set), coloured like X-AIR Edit's Aux Bus Sends. */
function HBar({ value, onChange, color, label, disabled, display }: { value: number; onChange: (v: number) => void; color: string; label: string; disabled?: boolean; display?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const at = (e: ReactPointerEvent) => { const r = ref.current!.getBoundingClientRect(); onChange(clamp01((e.clientX - r.left) / r.width)); };
  return <div className={disabled ? "xm-hbar disabled" : "xm-hbar"} title={tx(`${label} : ${display ?? formatDb(faderToDb(value)) + " dB"}`)}>
    <span className="xm-hbar-label" style={{ borderColor: color }}>{tx(label)}</span>
    <div ref={ref} className="xm-hbar-track" role="slider" aria-label={tx(label)} aria-valuetext={tx(display ?? `${formatDb(faderToDb(value))} dB`)} tabIndex={disabled ? -1 : 0}
      onKeyDown={e => { if (disabled) return; if (e.key === "ArrowRight") onChange(clamp01(value + .01)); if (e.key === "ArrowLeft") onChange(clamp01(value - .01)); }}
      onPointerDown={e => { if (disabled) return; dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); at(e); }}
      onPointerMove={e => { if (dragging.current) at(e); }} onPointerUp={() => { dragging.current = false; }}
      onDoubleClick={() => { if (!disabled) onChange(.75); }}>
      <div className="xm-hbar-fill" style={{ width: `${value * 100}%`, background: color }} />
      <div className="xm-hbar-zero" style={{ left: `${dbToFader(0) * 100}%` }} />
    </div>
    <b>{tx(display ?? formatDb(faderToDb(value)))}</b>
  </div>;
}

// ---------- MIXER overview ----------
export function MixerView({ values, open, strips }: ViewProps & { strips: Strip[] }) {
  const model = useMixerModel();
  return <div className="xm-overview">{strips.map(strip => {
    const input = isInput(strip), p = strip.prefix;
    const gain = gainControl(strip, values, model.micPreamps);
    const gainDb = gain ? lin(num(values, gain.address, linInv(0, gain.lo, gain.hi)), gain.lo, gain.hi) : null;
    const phantom = gain?.headamp ? num(values, `${gain.headamp}/phantom`) === 1 : false;
    const pan = num(values, `${p}/mix/pan`, .5);
    const eq = strip.kind === "fxsend" || strip.kind === "dca" ? null : eqThumb(values, strip);
    const gate = strip.kind === "ch" ? gateThumb(values, p) : null;
    const comp = strip.kind === "ch" || strip.kind === "bus" || strip.kind === "lr" ? compThumb(values, p) : null;
    return <div key={strip.id} className="xm-ov-col">
      <button type="button" className="xm-ov-gain" onClick={() => open(strip, "input")} title={tx("Gain d’entrée")}>
        <span>{tx(gainDb === null ? "" : `${gainDb >= 0 ? "+" : ""}${gainDb.toFixed(1)}`)}</span>
        {gainDb !== null && gain && <i style={{ width: `${linInv(gainDb, gain.lo, gain.hi) * 100}%` }} />}
      </button>
      <div className="xm-ov-flags">{strip.kind === "ch" && <>
        <span className={num(values, `${p}/preamp/invert`) === 1 ? "on" : ""} title={tx("Polarité inversée")}>{tx("Ø")}</span>
        <span className={phantom ? "on red" : ""} title={tx("Alimentation 48 V")}>48</span>
        <span className={num(values, `/config/chlink/${Math.floor((Number(strip.short) - 1) / 2) * 2 + 1}-${Math.floor((Number(strip.short) - 1) / 2) * 2 + 2}`) === 1 ? "on" : ""} title={tx("Couplage stéréo")}>∞</span>
      </>}</div>
      <button type="button" className="xm-ov-sends" onClick={() => open(strip, "sends")} title={tx("Envois vers les retours et les effets")}>
        {input ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => <i key={n} style={{ width: `${num(values, `${p}/mix/${pad(n)}/level`) * 100}%`, background: n <= 6 ? BUS_TINT[n - 1] : "#2563eb" }} />) : null}
      </button>
      {gate ? <Thumb label={tx("Gate")} points={gate.points} active={gate.active} onClick={() => open(strip, "gate")} /> : <div className="xm-thumb empty" />}
      {eq ? <Thumb label={tx("Égaliseur")} points={eq.points} fill={eq.fill} zero={20} active={eq.active} onClick={() => open(strip, "eq")} /> : <div className="xm-thumb empty" />}
      {comp ? <Thumb label={tx("Compresseur")} points={comp.points} active={comp.active} onClick={() => open(strip, "comp")} /> : <div className="xm-thumb empty" />}
      <button type="button" className="xm-ov-pan" onClick={() => open(strip, "main")} title={tx("Panoramique")}>
        {strip.kind !== "fxsend" && strip.kind !== "dca" && <i style={{ left: `${pan * 100}%` }} />}
      </button>
    </div>;
  })}</div>;
}

// ---------- CHANNEL summary ----------
export function ChannelView(props: ViewProps) {
  const model = useMixerModel();
  const { strip, values, set, canWrite, open } = props, p = strip.prefix;
  if (!isInput(strip)) return <NotAvailable>{tx("La vue Canal concerne les entrées. Pour un bus ou la façade, utilise EQ, Comp ou Main.")}</NotAvailable>;
  const gain = gainControl(strip, values, model.micPreamps);
  const gate = strip.kind === "ch" ? gateThumb(values, p) : null, eq = eqThumb(values, strip), comp = strip.kind === "ch" ? compThumb(values, p) : null;
  return <div className="xm-row-blocks">
    <Block title={tx("Entrée")} onTitle={() => open(strip, "input")}>
      {gain ? <VBar label={tx(gain.label)} disabled={!canWrite} value={num(values, gain.address, linInv(0, gain.lo, gain.hi))} display={`${lin(num(values, gain.address, linInv(0, gain.lo, gain.hi)), gain.lo, gain.hi).toFixed(1)} dB`}
        scale={scaleDb(gain.lo, gain.hi, gain.lo === -12 ? [-12, 0, 12, 24, 36, 48, 60] : [-18, -6, 0, 6, 18])} onChange={v => set(gain.address, v)} height={120} /> : <NotAvailable>{tx("Pas de gain.")}</NotAvailable>}
      {strip.kind === "ch" && <div className="xm-stack">
        <Toggle tone="cyan" disabled={!canWrite} on={num(values, `${p}/preamp/invert`) === 1} onClick={() => set(`${p}/preamp/invert`, num(values, `${p}/preamp/invert`) === 1 ? 0 : 1)} title={tx("Inverser la polarité")}>{tx("Ø Polarité")}</Toggle>
        <span className={gain?.headamp && num(values, `${gain.headamp}/phantom`) === 1 ? "xm-badge red" : "xm-badge"}>{tx("48 V ")}{tx(gain?.headamp && num(values, `${gain.headamp}/phantom`) === 1 ? "actif" : "coupé")}</span>
        <span className="xm-badge">{tx(num(values, `${p}/preamp/rtnsw`) === 1 ? "Source USB" : "Source A/D")}</span>
      </div>}
    </Block>
    {gate && <Block title={tx("Noise Gate")} onTitle={() => open(strip, "gate")}><Thumb label={tx("Gate")} points={gate.points} active={gate.active} /><Toggle tone="cyan" disabled={!canWrite} on={gate.active} onClick={() => set(`${p}/gate/on`, gate.active ? 0 : 1)}>{tx("Noise Gate")}</Toggle></Block>}
    <Block title={tx("Égaliseur")} onTitle={() => open(strip, "eq")}><Thumb label={tx("EQ")} points={eq.points} fill={eq.fill} zero={20} active={eq.active} />
      <Toggle tone="cyan" disabled={!canWrite} on={eq.active} onClick={() => set(`${p}/eq/on`, eq.active ? 0 : 1)}>{tx("Égaliseur")}</Toggle>
      {strip.kind === "ch" && <Toggle tone="cyan" disabled={!canWrite} on={num(values, `${p}/preamp/hpon`) === 1} onClick={() => set(`${p}/preamp/hpon`, num(values, `${p}/preamp/hpon`) === 1 ? 0 : 1)}>{tx("Low Cut ")}{tx(formatHz(logMap(num(values, `${p}/preamp/hpf`), 20, 400)))}{tx(" Hz")}</Toggle>}
    </Block>
    {comp && <Block title={tx("Compresseur")} onTitle={() => open(strip, "comp")}><Thumb label={tx("Comp")} points={comp.points} active={comp.active} /><Toggle tone="cyan" disabled={!canWrite} on={comp.active} onClick={() => set(`${p}/dyn/on`, comp.active ? 0 : 1)}>{tx("Compresseur")}</Toggle></Block>}
    <Block title={tx("Envois aux bus")} onTitle={() => open(strip, "sends")} className="wide">
      {BUSES.map((b, i) => <HBar key={b.id} label={tx(stripName(b, values))} color={BUS_TINT[i]!} disabled={!canWrite} value={num(values, `${p}/mix/${pad(i + 1)}/level`)} onChange={v => set(`${p}/mix/${pad(i + 1)}/level`, v)} />)}
      <h5>{tx("Envois aux effets")}</h5>
      {FXSENDS.map((f, i) => <HBar key={f.id} label={tx(stripName(f, values))} color="#2563eb" disabled={!canWrite} value={num(values, `${p}/mix/${pad(i + 7)}/level`)} onChange={v => set(`${p}/mix/${pad(i + 7)}/level`, v)} />)}
    </Block>
    <Block title={tx("Main Out")} onTitle={() => open(strip, "main")}>
      <Toggle tone="orange" disabled={!canWrite} on={num(values, `${p}/mix/lr`, 1) === 1} onClick={() => set(`${p}/mix/lr`, num(values, `${p}/mix/lr`, 1) === 1 ? 0 : 1)}>{tx("LR Main Stereo")}</Toggle>
      <Knob bipolar label={tx("Panorama")} disabled={!canWrite} value={num(values, `${p}/mix/pan`, .5)} reset={.5} display={panText(num(values, `${p}/mix/pan`, .5))} onChange={v => set(`${p}/mix/pan`, v)} />
    </Block>
  </div>;
}
export const panText = (pan: number) => Math.abs(pan - .5) < .005 ? "Centre" : `${pan < .5 ? "G" : "D"} ${Math.round(Math.abs(pan - .5) * 200)}`;

// ---------- INPUT ----------
export function InputView({ strip, values, set, canWrite, confirmed }: ViewProps) {
  const model=useMixerModel();
  const p = strip.prefix;
  if (strip.kind !== "ch" && strip.kind !== "aux" && strip.kind !== "fxrtn") return <NotAvailable>{tx("Les réglages d’entrée concernent les canaux et retours.")}</NotAvailable>;
  const trimAddress = `${p}/preamp/rtntrim`, trim = num(values, trimAddress, .5);
  const trimBar = <VBar label={tx("USB Trim")} help={tx("Niveau de la source USB")} disabled={!canWrite || (strip.kind === "ch" && !model.usbChannels)} value={trim} reset={.5} display={`${lin(trim, -18, 18) >= 0 ? "+" : ""}${lin(trim, -18, 18).toFixed(1)} dB`} scale={scaleDb(-18, 18, [-18, -12, -6, 0, 6, 12, 18])} onChange={v => set(trimAddress, v)} />;
  if (strip.kind !== "ch") return <div className="xm-row-blocks"><Block title={tx("Niveau du retour")}>{tx(trimBar)}</Block><NotAvailable>{tx("Ce retour stéréo n’a pas de préampli : seul le trim s’applique.")}</NotAvailable></div>;
  const usb = num(values, `${p}/preamp/rtnsw`) === 1;
  const source = num(values, `${p}/config/insrc`, Number(strip.short) - 1), headamp = source >= 0 && source < model.micPreamps ? `/headamp/${pad(source + 1)}` : null;
  const gain = headamp ? num(values, `${headamp}/gain`, linInv(0, -12, 60)) : 0;
  const phantom = headamp ? num(values, `${headamp}/phantom`) === 1 : false;
  const pair = Math.floor((Number(strip.short) - 1) / 2) * 2 + 1, link = `/config/chlink/${pair}-${pair + 1}`;
  const hpf = num(values, `${p}/preamp/hpf`);
  const insrcOptions = [...Array.from({ length: 16 }, (_, i) => `INP ${pad(i + 1)}`), "OFF"];
  return <div className="xm-row-blocks">
    <Block title={tx("Source du canal")}>
      <div className="xm-stack">
        <div className="xm-seg"><Toggle tone="green" disabled={!canWrite||!model.usbChannels} on={!usb} onClick={() => set(`${p}/preamp/rtnsw`, 0)} title={tx("Prise physique de la console")}>{tx("Mic/Line A/D")}</Toggle>
          <Toggle tone="green" disabled={!canWrite||!model.usbChannels} on={usb} onClick={() => set(`${p}/preamp/rtnsw`, 1)} title={tx("Piste venant de l’ordinateur")}>{tx("USB")}</Toggle></div>
        <Select label={tx("Entrée analogique")} disabled={!canWrite} value={source} options={insrcOptions} title={tx("Quelle prise physique alimente ce canal")}
          onChange={i => { if (confirm(tx(`Brancher ce canal sur ${insrcOptions[i]} ? Le son du canal va changer immédiatement.`))) set(`${p}/config/insrc`, i); }} />
        {model.usbChannels > 0 && <Select label={tx("Retour USB")} disabled={!canWrite} value={num(values, `${p}/config/rtnsrc`, Number(strip.short) - 1)} options={Array.from({ length: 18 }, (_, i) => `USB ${pad(i + 1)}`)} onChange={i => set(`${p}/config/rtnsrc`, i)} title={tx("Piste de l’ordinateur utilisée en mode USB")} />}
      </div>
      <div className="xm-stack">
        <Toggle tone="red" disabled={!canWrite || !headamp} on={phantom} title={tx("Alimentation fantôme (confirmation obligatoire)")}
          onClick={() => headamp && void confirmed({ [`${headamp}/phantom`]: phantom ? 0 : 1 }, `${tx(phantom ? "Désactiver" : "Activer")} le 48 V sur la prise IN ${source + 1} ? Cela concerne tous les canaux qui utilisent cette prise.`)}>{tx("48V Phantom")}</Toggle>
        <Toggle tone="cyan" disabled={!canWrite} on={num(values, `${p}/preamp/invert`) === 1} onClick={() => set(`${p}/preamp/invert`, num(values, `${p}/preamp/invert`) === 1 ? 0 : 1)}>{tx("Ø Polarity")}</Toggle>
        <Toggle tone="cyan" disabled={!canWrite} on={num(values, link) === 1} title={tx(`Couple les canaux ${pair} et ${pair + 1}`)}
          onClick={() => { if (confirm(tx(`${tx(num(values, link) === 1 ? "Découpler" : "Coupler en stéréo")} les canaux ${pair} et ${pair + 1} ?`))) set(link, num(values, link) === 1 ? 0 : 1); }}>{tx("Stereo Link ")}{tx(pair)}-{tx(pair + 1)}</Toggle>
      </div>
    </Block>
    <Block title={tx("Niveaux d’entrée")}>
      <div className="xm-bars">
        {headamp ? <VBar label={tx("Mic Gain")} help={tx("Amplification du préampli (agit sur la prise physique)")} disabled={!canWrite} value={gain} reset={linInv(0, -12, 60)} display={`${lin(gain, -12, 60) >= 0 ? "+" : ""}${lin(gain, -12, 60).toFixed(1)} dB`} scale={scaleDb(-12, 60, [-12, 0, 12, 24, 36, 48, 60])} onChange={v => set(`${headamp}/gain`, v)} /> : <NotAvailable>{tx("Pas de préampli micro pilotable pour cette source")}</NotAvailable>}
        {model.usbChannels > 0 && trimBar}
        <VBar label={tx("Low Cut")} help={tx("Coupe le grave sous cette fréquence")} disabled={!canWrite} value={hpf} display={`${formatHz(logMap(hpf, 20, 400))} Hz`} scale={freqScale(20, 400, [20, 40, 60, 90, 140, 230])} onChange={v => set(`${p}/preamp/hpf`, v)} />
      </div>
      <Toggle tone="cyan" disabled={!canWrite} on={num(values, `${p}/preamp/hpon`) === 1} onClick={() => set(`${p}/preamp/hpon`, num(values, `${p}/preamp/hpon`) === 1 ? 0 : 1)}>{tx("Low Cut actif")}</Toggle>
    </Block>
    <Block title={tx("Channel Insert")}>
      <Toggle tone="cyan" disabled={!canWrite} on={num(values, `${p}/insert/on`) === 1} onClick={() => set(`${p}/insert/on`, num(values, `${p}/insert/on`) === 1 ? 0 : 1)}>{tx("Insert FX")}</Toggle>
      <Select label={tx("Emplacement")} disabled={!canWrite} value={num(values, `${p}/insert/sel`)} options={["Off", "FX1 A", "FX1 B", "FX2 A", "FX2 B", "FX3 A", "FX3 B", "FX4 A", "FX4 B"]} onChange={i => set(`${p}/insert/sel`, i)} title={tx("Effet inséré directement dans ce canal")} />
      <p className="xm-note">{tx("Pour insérer un effet, il doit être réglé en mode Insert dans l’onglet Effets.")}</p>
    </Block>
  </div>;
}

// ---------- side-chain filter (gate & comp) ----------
const SC_TYPES = ["LC6", "LC12", "HC6", "HC12", "1.0", "2.0", "3.0", "5.0", "10.0"];
const KEYSRC = ["Self", ...Array.from({ length: 16 }, (_, i) => `Ch ${pad(i + 1)}`), ...Array.from({ length: 6 }, (_, i) => `Bus ${i + 1}`)];
function SideChain({ base, values, set, canWrite }: { base: string; values: Values; set: SetFn; canWrite: boolean }) {
  const on = num(values, `${base}/filter/on`) === 1, type = num(values, `${base}/filter/type`), f = logMap(num(values, `${base}/filter/f`, .5), 20, 20000);
  const pts = Array.from({ length: 41 }, (_, i) => {
    const x = logMap(i / 40, 20, 20000);
    const db = type <= 1 ? Math.min(0, 12 * (type + 1) * Math.log2(x / f)) : type <= 3 ? Math.min(0, -12 * (type - 1) * Math.log2(x / f)) : -Math.abs(Math.log2(x / f)) * 24 / Number(SC_TYPES[type]);
    return `${i * 3},${Math.min(60, -db * 1.2 + 4)}`;
  }).join(" ");
  return <Block title={tx("Side Chain Filter")}>
    <svg className={on ? "xm-mini-graph on" : "xm-mini-graph"} viewBox="0 0 120 64" preserveAspectRatio="none"><polygon points={`0,64 ${pts} 120,64`} /></svg>
    <div className="xm-stack row"><Toggle tone="cyan" disabled={!canWrite} on={on} onClick={() => set(`${base}/filter/on`, on ? 0 : 1)}>{tx("Filter")}</Toggle>
      <Select label={tx("KeySrc")} disabled={!canWrite} value={num(values, `${base}/keysrc`)} options={KEYSRC} onChange={i => set(`${base}/keysrc`, i)} title={tx("Le signal qui déclenche le traitement")} /></div>
    <div className="xm-bars">
      <VBar label={tx("Type")} disabled={!canWrite} value={type / 8} display={SC_TYPES[type]!} onChange={v => set(`${base}/filter/type`, Math.round(v * 8))} height={110} help={tx("LC = coupe-bas, HC = coupe-haut, chiffre = bande étroite (Q)")} />
      <VBar label={tx("Frequency")} disabled={!canWrite} value={num(values, `${base}/filter/f`, .5)} display={`${formatHz(f)} Hz`} onChange={v => set(`${base}/filter/f`, v)} height={110} />
    </div>
  </Block>;
}
function Envelope({ attack, hold, release }: { attack: number; hold: number; release: number }) {
  const a = 6 + attack * 30, h = 6 + hold * 30, r = 8 + release * 40, x0 = 10;
  return <svg className="xm-mini-graph on" viewBox="0 0 120 64"><polygon points={`${x0},60 ${x0 + a},10 ${x0 + a + h},10 ${Math.min(118, x0 + a + h + r)},60`} /><line x1={x0 + a} x2={x0 + a} y1="4" y2="60" className="xm-guide" /><line x1={x0 + a + h} x2={x0 + a + h} y1="4" y2="60" className="xm-guide" /></svg>;
}

// ---------- GATE ----------
const GATE_PRESETS: Record<string, [thr: number, range: number, attack: number, hold: number, release: number]> = {
  Kick: [-30, 40, 1, 20, 120], Snare: [-28, 30, 1, 30, 150], Acoustic: [-45, 20, 5, 50, 300], Vocal: [-50, 15, 10, 80, 400],
};
export function GateView({ strip, values, set, canWrite }: ViewProps) {
  if (strip.kind !== "ch") return <NotAvailable>{tx("La porte de bruit n’existe que sur les canaux 1 à 16.")}</NotAvailable>;
  const p = `${strip.prefix}/gate`, on = num(values, `${p}/on`) === 1, mode = num(values, `${p}/mode`);
  const thr = lin(num(values, `${p}/thr`), -80, 0), range = lin(num(values, `${p}/range`, 1), 3, 60);
  const applyPreset = (name: string) => {
    const [t, r, a, h, rel] = GATE_PRESETS[name]!;
    if (!confirm(tx(`Appliquer le préréglage gate « ${name} » ? (seuil ${t} dB, plage ${r} dB)`))) return;
    set(`${p}/thr`, linInv(t, -80, 0)); set(`${p}/range`, linInv(r, 3, 60)); set(`${p}/attack`, a / 120); set(`${p}/hold`, logInv(h, .02, 2000)); set(`${p}/release`, logInv(rel, 5, 4000)); set(`${p}/on`, 1);
  };
  return <div className="xm-row-blocks">
    <GainReduction strip={strip} kind="gate"/>
    <Block title={tx("Noise Gate")}>
      <Toggle tone="cyan" disabled={!canWrite} on={on} onClick={() => set(`${p}/on`, on ? 0 : 1)}>{tx("Noise Gate")}</Toggle>
      <h5>{tx("Presets")}</h5>{Object.keys(GATE_PRESETS).map(n => <button key={n} type="button" className="xm-preset" disabled={!canWrite} onClick={() => applyPreset(n)}>{tx(n)}</button>)}
    </Block>
    <Block title={tx("Gain")}>
      <svg className={on ? "xm-mini-graph big on" : "xm-mini-graph big"} viewBox="0 0 120 120"><line x1="0" y1="120" x2="120" y2="0" className="xm-guide" /><polyline points={transferPoints(gateCurve(thr, range, mode), 120, 120)} /></svg>
      <Radio label={tx("Mode")} disabled={!canWrite} value={mode} options={["Gate", "Exp 2:1", "Exp 3:1", "Exp 4:1", "Ducker"]} onChange={i => set(`${p}/mode`, i)} />
    </Block>
    <Block title={tx("Seuil et plage")}><div className="xm-bars">
      <VBar label={tx("Threshold")} disabled={!canWrite} value={num(values, `${p}/thr`)} display={`${thr.toFixed(1)} dB`} scale={scaleDb(-80, 0, [-80, -60, -40, -20, -10])} onChange={v => set(`${p}/thr`, v)} help={tx("Niveau sous lequel la porte se ferme")} />
      <VBar label={tx("Range")} disabled={!canWrite} value={num(values, `${p}/range`, 1)} display={`${range.toFixed(0)} dB`} scale={scaleDb(3, 60, [10, 20, 30, 40, 50, 60])} onChange={v => set(`${p}/range`, v)} help={tx("De combien on baisse quand c’est fermé")} />
    </div></Block>
    <Block title={tx("Gain Envelope")}>
      <Envelope attack={num(values, `${p}/attack`)} hold={num(values, `${p}/hold`)} release={num(values, `${p}/release`)} />
      <div className="xm-bars">
        <VBar label={tx("Attack")} height={110} disabled={!canWrite} value={num(values, `${p}/attack`)} display={`${lin(num(values, `${p}/attack`), 0, 120).toFixed(0)} ms`} onChange={v => set(`${p}/attack`, v)} />
        <VBar label={tx("Hold")} height={110} disabled={!canWrite} value={num(values, `${p}/hold`)} display={`${formatMs(logMap(num(values, `${p}/hold`), .02, 2000))} ms`} onChange={v => set(`${p}/hold`, v)} />
        <VBar label={tx("Release")} height={110} disabled={!canWrite} value={num(values, `${p}/release`)} display={`${formatMs(logMap(num(values, `${p}/release`), 5, 4000))} ms`} onChange={v => set(`${p}/release`, v)} />
      </div>
    </Block>
    <SideChain base={p} values={values} set={set} canWrite={canWrite} />
  </div>;
}

// ---------- COMP ----------
const COMP_PRESETS: Record<string, [thr: number, ratio: number, attack: number, release: number, knee: number, gain: number]> = {
  Kick: [-20, 6, 10, 100, 2, 3], Snare: [-18, 5, 5, 120, 2, 3], Bass: [-20, 6, 20, 150, 3, 4], Vocal: [-24, 5, 10, 150, 3, 4],
};
export function CompView({ strip, values, set, canWrite, showMeter=true }: ViewProps & {showMeter?:boolean}) {
  if (!(strip.kind === "ch" || strip.kind === "bus" || strip.kind === "lr")) return <NotAvailable>{tx("Le compresseur existe sur les canaux, les bus et la façade.")}</NotAvailable>;
  const p = `${strip.prefix}/dyn`, on = num(values, `${p}/on`) === 1;
  const thr = lin(num(values, `${p}/thr`, 1), -60, 0), ratio = num(values, `${p}/ratio`, 6), knee = Math.round(lin(num(values, `${p}/knee`), 0, 5)), gain = lin(num(values, `${p}/mgain`), 0, 24), exp = num(values, `${p}/mode`) === 1;
  const applyPreset = (name: string) => {
    const [t, r, a, rel, k, g] = COMP_PRESETS[name]!;
    if (!confirm(tx(`Appliquer le préréglage compresseur « ${name} » ? (seuil ${t} dB, ratio ${RATIOS[r]}:1)`))) return;
    set(`${p}/thr`, linInv(t, -60, 0)); set(`${p}/ratio`, r); set(`${p}/attack`, a / 120); set(`${p}/release`, logInv(rel, 5, 4000)); set(`${p}/knee`, k / 5); set(`${p}/mgain`, g / 24); set(`${p}/mix`, 1); set(`${p}/mode`, 0); set(`${p}/on`, 1);
  };
  return <div className="xm-row-blocks">
    {showMeter&&<GainReduction strip={strip}/>}
    <Block title={tx("Compressor")}>
      <Toggle tone="cyan" disabled={!canWrite} on={on} onClick={() => set(`${p}/on`, on ? 0 : 1)}>{tx("Compressor")}</Toggle>
      <h5>{tx("Presets")}</h5>{Object.keys(COMP_PRESETS).map(n => <button key={n} type="button" className="xm-preset" disabled={!canWrite} onClick={() => applyPreset(n)}>{tx(n)}</button>)}
    </Block>
    <Block title={tx("Gain")}>
      <svg className={on ? "xm-mini-graph big on" : "xm-mini-graph big"} viewBox="0 0 120 120"><line x1="0" y1="120" x2="120" y2="0" className="xm-guide" /><polyline points={transferPoints(compCurve(thr, ratio, knee, gain, exp), 120, 120, -60, 0)} /></svg>
      <div className="xm-stack row">
        <Radio label={tx("Mode")} disabled={!canWrite} value={exp ? 1 : 0} options={["Comp", "Exp"]} onChange={i => set(`${p}/mode`, i)} />
        <Radio label={tx("Knee")} disabled={!canWrite} value={knee} options={["0", "1", "2", "3", "4", "5"]} onChange={i => set(`${p}/knee`, i / 5)} />
      </div>
    </Block>
    <Block title={tx("Détection")}>
      <Radio label={tx("Enveloppe")} disabled={!canWrite} value={num(values, `${p}/env`, 1)} options={["Lin", "Log"]} onChange={i => set(`${p}/env`, i)} />
      <Radio label={tx("Détecteur")} disabled={!canWrite} value={num(values, `${p}/det`)} options={["Peak", "RMS"]} onChange={i => set(`${p}/det`, i)} />
      <Toggle tone="cyan" disabled={!canWrite} on={num(values, `${p}/auto`) === 1} onClick={() => set(`${p}/auto`, num(values, `${p}/auto`) === 1 ? 0 : 1)} title={tx("La console choisit attaque et relâchement")}>{tx("Auto Time")}</Toggle>
    </Block>
    <Block title={tx("Réglages")}><div className="xm-bars">
      <VBar label={tx("Threshold")} disabled={!canWrite} value={num(values, `${p}/thr`, 1)} display={`${thr.toFixed(1)} dB`} scale={scaleDb(-60, 0, [-60, -50, -40, -30, -20, -10])} onChange={v => set(`${p}/thr`, v)} help={tx("Niveau à partir duquel il agit")} />
      <VBar label={tx("Ratio")} disabled={!canWrite} value={ratio / 11} display={`${RATIOS[ratio]}:1`} onChange={v => set(`${p}/ratio`, Math.round(v * 11))} help={tx("Force de la compression")} />
      <VBar label={tx("Mix")} disabled={!canWrite} value={num(values, `${p}/mix`, 1)} display={`${lin(num(values, `${p}/mix`, 1), 0, 100).toFixed(0)} %`} onChange={v => set(`${p}/mix`, v)} help={tx("Part de son compressé")} />
      <VBar label={tx("Gain")} disabled={!canWrite} value={num(values, `${p}/mgain`)} display={`${gain.toFixed(1)} dB`} onChange={v => set(`${p}/mgain`, v)} help={tx("Rattrapage de volume")} />
    </div></Block>
    <Block title={tx("Gain Envelope")}>
      <Envelope attack={num(values, `${p}/attack`)} hold={num(values, `${p}/hold`)} release={num(values, `${p}/release`)} />
      <div className="xm-bars">
        <VBar label={tx("Attack")} height={110} disabled={!canWrite} value={num(values, `${p}/attack`)} display={`${lin(num(values, `${p}/attack`), 0, 120).toFixed(0)} ms`} onChange={v => set(`${p}/attack`, v)} />
        <VBar label={tx("Hold")} height={110} disabled={!canWrite} value={num(values, `${p}/hold`)} display={`${formatMs(logMap(num(values, `${p}/hold`), .02, 2000))} ms`} onChange={v => set(`${p}/hold`, v)} />
        <VBar label={tx("Release")} height={110} disabled={!canWrite} value={num(values, `${p}/release`)} display={`${formatMs(logMap(num(values, `${p}/release`), 5, 4000))} ms`} onChange={v => set(`${p}/release`, v)} />
      </div>
    </Block>
    <SideChain base={p} values={values} set={set} canWrite={canWrite} />
  </div>;
}

// ---------- EQ ----------
const EQ_W = 1000, EQ_H = 300, BAND_COLORS = ["#2dd4bf", "#14b8a6", "#ec4899", "#f59e0b", "#3b82f6", "#a855f7"], BAND_NAMES4 = ["Low", "LoMid", "HiMid", "High"], BAND_NAMES6 = ["Low", "Low 2", "LoMid", "HiMid", "High 2", "High"];
const xOf = (f: number) => logInv(f, 20, 20000) * EQ_W, yOf = (db: number) => EQ_H / 2 - db / 18 * (EQ_H / 2);
export function EqView(props: ViewProps) {
  const {strip,values,set,canWrite}=props;
  const model=useMixerModel();
  const output=model.family==='xair'&&(strip.kind==='bus'||strip.kind==='lr');
  const spectrum=useEqSpectrum(strip,values,!output||values[`${strip.prefix}/eq/mode`]===0,canWrite);
  const svg = useRef<SVGSVGElement>(null), drag = useRef<number | null>(null);
  const [active, setActive] = useState(0);
  const p = strip.prefix, count = strip.kind === "bus" || strip.kind === "lr" ? 6 : 4;
  const hasEq = strip.kind !== "fxsend" && strip.kind !== "dca";
  const bands = readEq(values, p, count), eqOn = num(values, `${p}/eq/on`, 1) === 1;
  const hasHpf = strip.kind === "ch", hpfOn = hasHpf && num(values, `${p}/preamp/hpon`) === 1, hpf = logMap(num(values, `${p}/preamp/hpf`), 20, 400);
  const curve = useMemo(() => Array.from({ length: 200 }, (_, i) => { const f = logMap(i / 199, 20, 20000); return `${(i / 199 * EQ_W).toFixed(1)},${yOf(Math.max(-18, Math.min(18, eqResponse(bands, f, eqOn, hpfOn ? hpf : undefined)))).toFixed(1)}`; }).join(" "), [JSON.stringify(bands), eqOn, hpfOn, hpf]);
  if (!hasEq) return <NotAvailable>{tx("Pas d’égaliseur sur cette sortie.")}</NotAvailable>;
  const move = (e: ReactPointerEvent) => {
    if (drag.current === null || !canWrite || !svg.current) return;
    const transform = svg.current.getScreenCTM();
    if (!transform || transform.a * transform.d === transform.b * transform.c) return;
    const screenPoint = svg.current.createSVGPoint();
    screenPoint.x = e.clientX;
    screenPoint.y = e.clientY;
    const point = screenPoint.matrixTransform(transform.inverse());
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
    const band = drag.current, base = `${p}/eq/${band + 1}`;
    set(`${base}/f`, clamp01(point.x / EQ_W));
    const type = bands[band]!.type;
    if (type !== 0 && type !== 5) {
      const db = Math.max(-15, Math.min(15, 18 - point.y / EQ_H * 36));
      set(`${base}/g`, linInv(Math.round(db * 4) / 4, -15, 15));
    }
  };
  const mode=output?<OutputEqMode {...props}/>:null;
  if(output&&![0,1,2].includes(Number(values[`${p}/eq/mode`])))return <div className="xm-eq">{mode}<p>{tx('Non reçu')}</p></div>;
  if(output&&[1,2].includes(num(values,`${p}/eq/mode`)))return <div className="xm-eq">{mode}<Toggle tone="cyan" disabled={!canWrite} on={eqOn} onClick={()=>set(`${p}/eq/on`,eqOn?0:1)}>EQ</Toggle><OutputGraphicEq {...props}/>{spectrum.controls}<svg className="output-rta" viewBox={`0 0 ${EQ_W} ${EQ_H}`} aria-label={tx('Spectre mesuré, échelle indépendante en dBFS')}>{spectrum.overlay(EQ_W,EQ_H)}</svg></div>;
  const names = count === 6 ? BAND_NAMES6 : BAND_NAMES4;
  return <div className="xm-eq">
    {mode}
    <svg ref={svg} className={eqOn ? "xm-eq-graph" : "xm-eq-graph off"} viewBox={`0 0 ${EQ_W} ${EQ_H}`} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onLostPointerCapture={() => { drag.current = null; }}>
      {[30, 50, 100, 200, 300, 500, 1000, 2000, 3000, 5000, 10000].map(f => <g key={f}><line x1={xOf(f)} x2={xOf(f)} y1={0} y2={EQ_H} className="xm-grid" /><text x={xOf(f) + 3} y={EQ_H - 5} className="xm-grid-label">{tx(formatHz(f))}</text></g>)}
      {[-12, -6, 0, 6, 12].map(d => <g key={d}><line x1={0} x2={EQ_W} y1={yOf(d)} y2={yOf(d)} className={d === 0 ? "xm-grid zero" : "xm-grid"} /><text x={4} y={yOf(d) - 3} className="xm-grid-label">{tx(d > 0 ? `+${d}` : d)}</text></g>)}
      {spectrum.overlay(EQ_W,EQ_H)}
      <polygon points={`0,${EQ_H / 2} ${curve} ${EQ_W},${EQ_H / 2}`} className="xm-eq-fill" />
      <polyline points={curve} className="xm-eq-curve" />
      {hpfOn && <g><line x1={xOf(hpf)} x2={xOf(hpf)} y1={0} y2={EQ_H} stroke="#67e8f9" strokeWidth="1.5" /><text x={xOf(hpf) + 4} y={16} className="xm-grid-label">{tx("Low Cut")}</text></g>}
      {bands.map((b, i) => { const x = xOf(b.f), y = yOf(b.type === 0 || b.type === 5 ? 0 : b.g); return <g key={i} pointerEvents="none">
        <line x1={x} x2={x} y1={0} y2={EQ_H} stroke={BAND_COLORS[i]} strokeOpacity=".5" />
        <circle cx={x} cy={14} r={11} fill={BAND_COLORS[i]} /><text x={x} y={18} textAnchor="middle" className="xm-node-num">{tx(i + 1)}</text>
        <circle cx={x} cy={y} r={i === active ? 22 : 18} className="xm-eq-node" stroke={BAND_COLORS[i]} pointerEvents="all"
          onPointerDown={e => { setActive(i); if (!canWrite) return; drag.current = i; svg.current!.setPointerCapture(e.pointerId); }}
          onWheel={e => { if (canWrite) set(`${p}/eq/${i + 1}/q`, clamp01(qToWire(b.q) + Math.sign(e.deltaY) * .03)); }} />
        <line x1={x - 6} x2={x + 6} y1={y} y2={y} stroke="#fff" /><line x1={x} x2={x} y1={y - 6} y2={y + 6} stroke="#fff" />
      </g>; })}
    </svg>
    <div className="xm-eq-panel">
      <div className="xm-stack">
        <Toggle tone="cyan" disabled={!canWrite} on={eqOn} onClick={() => set(`${p}/eq/on`, eqOn ? 0 : 1)}>{tx("EQ")}</Toggle>
        <button type="button" className="xm-preset" disabled={!canWrite} onClick={() => { if (confirm(tx("Remettre tous les gains de l’égaliseur à 0 dB ?"))) bands.forEach((_, i) => set(`${p}/eq/${i + 1}/g`, .5)); }}>{tx("RESET")}</button>
        {hasHpf && <><Toggle tone="cyan" disabled={!canWrite} on={hpfOn} onClick={() => set(`${p}/preamp/hpon`, hpfOn ? 0 : 1)}>{tx("Low Cut")}</Toggle>
          <Knob label={tx("Low Cut")} disabled={!canWrite} value={num(values, `${p}/preamp/hpf`)} display={`${formatHz(hpf)} Hz`} onChange={v => set(`${p}/preamp/hpf`, v)} /></>}
      </div>
      {bands.map((b, i) => { const base = `${p}/eq/${i + 1}`, cut = b.type === 0 || b.type === 5; return <div key={i} className={i === active ? "xm-band active" : "xm-band"} style={{ "--band": BAND_COLORS[i] } as React.CSSProperties} onClick={() => setActive(i)}>
        <b>{tx(names[i])}</b>
        <Select label={tx("Mode")} disabled={!canWrite} value={b.type} options={EQ_TYPES} onChange={t => set(`${base}/type`, t)} />
        <div className="xm-band-knobs">
          <Knob size={34} label={tx("Gain")} bipolar disabled={!canWrite || cut} value={linInv(b.g, -15, 15)} reset={.5} display={cut ? "—" : `${b.g > 0 ? "+" : ""}${b.g.toFixed(2)} dB`} onChange={v => set(`${base}/g`, v)} />
          <Knob size={34} label={tx("Freq")} disabled={!canWrite} value={logInv(b.f, 20, 20000)} display={`${formatHz(b.f)} Hz`} onChange={v => set(`${base}/f`, v)} />
          <Knob size={34} label={tx("Qual")} disabled={!canWrite || cut} value={qToWire(b.q)} display={qFromWire(qToWire(b.q)).toFixed(1)} onChange={v => set(`${base}/q`, v)} />
        </div>
      </div>; })}
    </div>
    {spectrum.controls}
  </div>;
}

// ---------- SENDS ----------
export function SendsView({ strip, values, set, canWrite }: ViewProps) {
  if (!isInput(strip)) return <NotAvailable>{tx("Les envois partent des entrées et des retours d’effets. Sélectionne un canal.")}</NotAvailable>;
  const p = strip.prefix;
  const col = (n: number, target: Strip, color: string) => {
    const level = `${p}/mix/${pad(n)}/level`, tap = `${p}/mix/${pad(n)}/tap`;
    return <div key={n} className="xm-send-col">
      <div className="xm-radio vertical">{tapNames.map((t, i) => <label key={t} className={num(values, tap, n <= 6 ? 3 : 4) === i ? "on" : ""} title={tx(t)}><input type="radio" disabled={!canWrite} checked={num(values, tap, n <= 6 ? 3 : 4) === i} onChange={() => set(tap, i)} /><span>{tx(t)}</span></label>)}</div>
      <span className="xm-send-name" style={{ background: color }}>{stripName(target, values)}</span>
      <b>{tx(formatDb(faderToDb(num(values, level))))}{tx(" dB")}</b>
      <div className="xm-send-fader"><Fader label={tx(`Envoi vers ${stripName(target, values)}`)} disabled={!canWrite} value={num(values, level)} reset={.75} onChange={v => set(level, v)} /></div>
      <small>{n <= 6 ? `Bus ${n}` : `FX ${n - 6}`}</small>
    </div>;
  };
  return <div className="xm-sends-view">
    <div className="xm-send-group"><h5>{tx("Retours (bus)")}</h5><div role="region" aria-label={tx("Retours (bus)")} tabIndex={0}>{tx(BUSES.map((b, i) => col(i + 1, b, BUS_TINT[i]!)))}</div></div>
    <div className="xm-send-group"><h5>{tx("Effets")}</h5><div role="region" aria-label={tx("Effets")} tabIndex={0}>{tx(FXSENDS.map((f, i) => col(i + 7, f, "#2563eb")))}</div></div>
  </div>;
}

// ---------- MAIN ----------
export function MainView({ strip, values, set, canWrite }: ViewProps) {
  const p = strip.prefix, input = isInput(strip);
  const bit = (address: string, i: number) => (num(values, address) >> i & 1) === 1;
  const flip = (address: string, i: number) => set(address, num(values, address) ^ (1 << i));
  const pan = num(values, `${p}/mix/pan`, .5);
  const hasLr = input || strip.kind === "bus", hasPan = input || strip.kind === "bus" || strip.kind === "lr", hasGroups = strip.kind !== "lr" && strip.kind !== "dca";
  return <div className="xm-row-blocks">
    <Block title={tx("Main Output")}>
      {hasLr ? <Toggle tone="orange" disabled={!canWrite} on={num(values, `${p}/mix/lr`, 1) === 1} onClick={() => set(`${p}/mix/lr`, num(values, `${p}/mix/lr`, 1) === 1 ? 0 : 1)} title={tx("Envoyer en façade")}>{tx("LR Main Stereo")}</Toggle> : <NotAvailable>—</NotAvailable>}
      {hasPan && <><h5>{tx("Panorama ")}{tx(panText(pan))}</h5>
        <div className="xm-panorama" role="slider" aria-label={tx("Panorama")} aria-valuetext={tx(panText(pan))} onDoubleClick={() => canWrite && set(`${p}/mix/pan`, .5)}
          onPointerDown={e => { if (!canWrite) return; const r = e.currentTarget.getBoundingClientRect(); set(`${p}/mix/pan`, clamp01((e.clientX - r.left) / r.width)); e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={e => { if (!canWrite || !e.buttons) return; const r = e.currentTarget.getBoundingClientRect(); set(`${p}/mix/pan`, clamp01((e.clientX - r.left) / r.width)); }}>
          <svg viewBox="0 0 200 60" preserveAspectRatio="none"><polygon points="0,0 100,30 0,60" /><polygon points="200,0 100,30 200,60" /></svg><i style={{ left: `${pan * 100}%` }} />
        </div></>}
    </Block>
    {hasGroups && <Block title={tx("Group Assignments")}>
      <div className="xm-groups">
        <div><h5>{tx("DCA Group")}</h5>{[0, 1, 2, 3].map(i => <button key={i} type="button" className={bit(`${p}/grp/dca`, i) ? "xm-round on" : "xm-round"} disabled={!canWrite} onClick={() => flip(`${p}/grp/dca`, i)} title={tx(`Commandé par le DCA ${i + 1}`)}>{tx(i + 1)}</button>)}</div>
        <div><h5>{tx("Mute Group")}</h5>{[0, 1, 2, 3].map(i => <button key={i} type="button" className={bit(`${p}/grp/mute`, i) ? "xm-square on" : "xm-square"} disabled={!canWrite} onClick={() => flip(`${p}/grp/mute`, i)} title={tx(`Coupé avec le groupe ${i + 1}`)}>{tx(i + 1)}</button>)}</div>
        {strip.kind === "ch" && <div><h5>{tx("Auto Mix")}</h5>
          <Radio label={tx("Groupe auto-mix")} disabled={!canWrite} value={num(values, `${p}/automix/group`)} options={["Off", "X", "Y"]} onChange={i => set(`${p}/automix/group`, i)} />
          <VBar label={tx("Weight")} height={100} disabled={!canWrite} value={num(values, `${p}/automix/weight`, .5)} reset={.5} display={`${lin(num(values, `${p}/automix/weight`, .5), -12, 12).toFixed(1)} dB`} onChange={v => set(`${p}/automix/weight`, v)} help={tx("Priorité dans l’auto-mix")} />
        </div>}
      </div>
    </Block>}
  </div>;
}

// ---------- FX ----------
export function FxView({ values, set, canWrite, confirmed, open }: ViewProps) {
  return <div className="xm-fx-view">
    <div className="xm-fx-slots">{[1, 2, 3, 4].map(n => {
      const type = num(values, `/fx/${n}/type`, -1), info = FX_INFO[type], insert = num(values, `/fx/${n}/insert`) === 1;
      const rtn = INPUTS.find(s => s.id === `rtn${n}`)!;
      const senders = INPUTS.filter(s => s.kind !== "fxrtn" && num(values, `${s.prefix}/mix/${pad(n + 6)}/level`) > .01);
      // Channels whose insert points at this FX slot (Fx{n}A or Fx{n}B).
      const inserted = INPUTS.filter(s => s.kind === "ch" && num(values, `${s.prefix}/insert/on`) === 1 && Math.ceil(num(values, `${s.prefix}/insert/sel`) / 2) === n);
      return <section key={n} className="xm-fx-slot">
        <h4>{tx("FX ")}{tx(n)}</h4>
        <select disabled={!canWrite} value={type} aria-label={tx(`Type de l’effet ${n}`)} onChange={e => { const next = Number(e.target.value); void confirmed({ [`/fx/${n}/type`]: next }, `Remplacer l’effet ${n} (${info?.name}) par ${FX_INFO[next]?.name} ? Tous les canaux qui l’utilisent seront concernés.`); }}>
          {!info&&<option value={type}>—</option>}{FX_INFO.map((f, i) => <option key={f.code} value={i}>{tx(f.name)}</option>)}
        </select>
        <FxSlotLaunch slot={n} algorithm={type} canTap={canWrite}/>
        <p className="xm-fx-family">{tx(info?.family)}</p><p className="xm-fx-text">{tx(info?.text)}</p>
        <div className="xm-stack row">
          <Toggle tone="cyan" disabled={!canWrite} on={insert} title={tx("Insert : l’effet est placé directement dans un canal au lieu d’être en départ / retour")}
            onClick={() => { if (confirm(tx(insert ? `Repasser l’effet ${n} en départ / retour ?` : `Passer l’effet ${n} en mode Insert ? Il ne sera plus disponible en départ / retour.`))) set(`/fx/${n}/insert`, insert ? 0 : 1); }}>{tx(insert ? "Mode Insert" : "Départ / retour")}</Toggle>
          <Toggle tone="red" disabled={!canWrite} on={num(values, `${rtn.prefix}/mix/on`, 1) === 0} onClick={() => set(`${rtn.prefix}/mix/on`, num(values, `${rtn.prefix}/mix/on`, 1) === 1 ? 0 : 1)}>{tx("Mute retour")}</Toggle>
        </div>
        {insert && !inserted.length && <p className="xm-note warn">{tx("Cet effet est en mode Insert mais aucun canal ne l’utilise : les envois vers lui ne s’entendent pas. Clique sur « Mode Insert » pour le repasser en départ / retour.")}</p>}
        {insert && inserted.length > 0 && <p className="xm-note">{tx("Inséré sur : ")}{inserted.map(s => stripName(s, values)).join(", ")}.</p>}
        <HBar label={tx("Retour")} color="#22c55e" disabled={!canWrite} value={num(values, `${rtn.prefix}/mix/fader`)} onChange={v => set(`${rtn.prefix}/mix/fader`, v)} />
        <div className="xm-fx-meter"><Meter indexes={rtn.meters} /></div>
        <h5>{tx("Canaux envoyés")}</h5>
        <p className="xm-fx-senders">{senders.length ? senders.map(s => <button key={s.id} type="button" onClick={() => open(s, "sends")}>{stripName(s, values)}</button>) : <em>{tx("Aucun canal n’envoie vers cet effet.")}</em>}</p>
      </section>;
    })}</div>
    <FxRackCatalog/>
    <details className="xm-fx-params"><summary>{tx("Paramètres de l’effet (lecture, modification et presets)")}</summary><FxConsole /></details>
  </div>;
}

// ---------- ROUTING ----------
const ROUTE_SOURCES = ["Ch01", "Ch02", "Ch03", "Ch04", "Ch05", "Ch06", "Ch07", "Ch08", "Ch09", "Ch10", "Ch11", "Ch12", "Ch13", "Ch14", "Ch15", "Ch16", "AuxL", "AuxR", "Fx1L", "Fx1R", "Fx2L", "Fx2R", "Fx3L", "Fx3R", "Fx4L", "Fx4R", "Bus1", "Bus2", "Bus3", "Bus4", "Bus5", "Bus6", "Send1", "Send2", "Send3", "Send4", "L", "R", ...Array.from({ length: 18 }, (_, i) => `U${pad(i + 1)}`)];
const ROUTE_TAPS = ["AIN", "AIN+M", "IN", "IN+M", "PREEQ", "PREEQ+M", "POSTEQ", "POSTEQ+M", "PRE", "PRE+M", "POST"];
const MAIN_SOURCES = ["LR", "MON", "U01-02", "U03-04", "U05-06", "U07-08", "U09-10", "U11-12", "U13-14", "U15-16", "U17-18"];
export function RoutingView(props: ViewProps) {
  const model = useMixerModel();
  return <MixerRouting key={model.id} {...props}/>;
}
function MixerRouting({ values, canWrite, confirmed }: ViewProps) {
  const model = useMixerModel();
  const hasUsbInterface = model.usbRecorder === 'interface';
  const mainSources = hasUsbInterface ? MAIN_SOURCES : MAIN_SOURCES.slice(0, 2);
  const auxSources = hasUsbInterface ? ROUTE_SOURCES : ROUTE_SOURCES.slice(0, 38);
  const [draft, setDraft] = useState<Record<string, number>>({});
  const value = (a: string, fallback = 0) => draft[a] ?? num(values, a, fallback);
  const change = (a: string, v: number) => setDraft(d => ({ ...d, [a]: v }));
  const changed = Object.entries(draft).filter(([a, v]) => num(values, a) !== v);
  const rows = (group: string, count: number, label: (i: number) => string, withTap: boolean, sources: string[], usbLimit = false) =>
    Array.from({ length: count }, (_, i) => {
      const base = `/routing/${group}/${pad(i + 1)}`, src = `${base}/src`, pos = `${base}/pos`;
      return <tr key={base} className={draft[src] !== undefined || draft[pos] !== undefined ? "changed" : ""}>
        <th>{tx(label(i))}</th>
        <td><select disabled={!canWrite} value={value(src, i)} onChange={e => change(src, Number(e.target.value))} aria-label={tx("Source")+" "+tx(label(i))}>{(usbLimit ? sources.slice(0, 38) : sources).map((s, k) => <option key={s} value={k}>{tx(s)}</option>)}</select></td>
        {withTap && <td><select disabled={!canWrite} value={value(pos, 8)} onChange={e => change(pos, Number(e.target.value))} aria-label={tx(`Prélèvement ${label(i)}`)}>{ROUTE_TAPS.map((t, k) => <option key={t} value={k}>{tx(t)}</option>)}</select></td>}
      </tr>;
    });
  return <div className="xm-routing">
    <div className="xm-routing-actions">
      <span>{tx(changed.length ? `${changed.length} modification(s) en attente` : "Aucune modification en attente")}</span>
      <button type="button" disabled={!canWrite || !changed.length} onClick={() => void confirmed(Object.fromEntries(changed), `Appliquer ${changed.length} changement(s) de routage ? Une sortie mal routée peut couper la façade ou un retour.`).then(ok => { if (ok) setDraft({}); })}>{tx("Appliquer (avec aperçu)")}</button>
      <button type="button" disabled={!changed.length} onClick={() => setDraft({})}>{tx("Annuler")}</button>
    </div>
    <div className="xm-routing-grid">
      <section><h5>{tx("Sorties principales")}</h5><table><tbody>{tx(rows("main", 2, i => i === 0 ? "Main L/R" : "Casque", false, mainSources))}</tbody></table></section>
      <section><h5>{tx("Sorties Aux (prises)")}</h5><table><thead><tr><th>{tx("Sortie")}</th><th>{tx("Source")}</th><th>{tx("Prélèvement")}</th></tr></thead><tbody>{tx(rows("aux", model.monitorOutputs, i => `Aux ${i + 1}`, true, auxSources))}</tbody></table></section>
      {hasUsbInterface && <section><h5>{tx("USB vers l’ordinateur")}</h5><table><thead><tr><th>{tx("Piste")}</th><th>{tx("Source")}</th><th>{tx("Prélèvement")}</th></tr></thead><tbody>{tx(rows("usb", model.usbChannels, i => `USB ${i + 1}`, true, ROUTE_SOURCES, true))}</tbody></table></section>}
      {hasUsbInterface && <section><h5>{tx("P16 (retours personnels)")}</h5><table><thead><tr><th>{tx("Canal")}</th><th>{tx("Source")}</th><th>{tx("Prélèvement")}</th></tr></thead><tbody>{tx(rows("p16", 16, i => `P16 ${i + 1}`, true, ROUTE_SOURCES))}</tbody></table></section>}
    </div>
  </div>;
}

// ---------- METERS ----------
export function MeterView({values={},onInspect}:{values?:Values;onInspect?:(s:Strip)=>void}={}) {
 const {INPUTS,BUSES,FXSENDS,MAIN}=useAirStrips();
 const groups=[{title:'Entrées',items:INPUTS.filter(s=>s.kind!=='fxrtn')},{title:'Bus',items:BUSES},
   {title:'Envois FX',items:FXSENDS},{title:'Retours FX',items:INPUTS.filter(s=>s.kind==='fxrtn')},{title:'Main',items:[MAIN]}];
 return <div className="xm-meter-view meter-overview">
   <MeterDisplaySettings/>
   {groups.map(g=><section key={g.title} className="xm-meter-group"><h5>{tx(g.title)} <small>dBFS</small></h5><div><div aria-hidden="true" className="meter-axis">{[0,-12,-24,-36,-48,-60].map(n=><span key={n}>{n}</span>)}</div>{g.items.map(s=>{
     const name=stripName(s,values);
     return <div className="xm-meter-cell" key={s.id}><Meter indexes={s.meters} wide/>{onInspect?<button type="button" title={name} onClick={()=>onInspect(s)}>{name}</button>:<small>{name}</small>}</div>;
   })}</div></section>)}
   <section className="xm-meter-group"><h5>{tx("Mon/Solo")}</h5><div><div className="xm-meter-cell"><Meter indexes={[38,39]} wide/><small>L/R</small></div></div></section>
 </div>;
}
export { stripColor };
