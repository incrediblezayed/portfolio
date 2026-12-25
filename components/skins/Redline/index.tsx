"use client";

import { useState } from "react";
import { cases, experience, philosophy, profile, projects } from "@/content";
import type { Case, OptionRow, Role } from "@/lib/types";
import styles from "./Redline.module.css";

/* Redline — the portfolio as a marked-up manuscript.
   Every decision is an edit: what got cut stays on the page, struck in red,
   with the reason in the margin. One switch hides the markup and leaves the
   clean copy. */

type Voiced<T> = { voices: { product?: T; tech?: T } };

function product<T>(node: Voiced<T>): T {
  return (node.voices.product ?? node.voices.tech) as T;
}

function tech<T>(node: Voiced<T>): T | undefined {
  return node.voices.product ? node.voices.tech : undefined;
}

const DEAD = /no longer live|never shipped|taken down/i;

export function Redline() {
  const [markup, setMarkup] = useState(true);

  return (
    <div className={markup ? styles.root : `${styles.root} ${styles.off}`}>
      <header className={styles.bar}>
        <a className={styles.barName} href="#top">
          {profile.name}
        </a>
        <nav className={styles.barNav} aria-label="Sections">
          <a href="#decisions">Decisions</a>
          <a href="#history">History</a>
          <a href="#shelf">Shelf</a>
          <a href="#contact">Contact</a>
          <a href="/let-go">Play it ↗</a>
        </nav>
        <button
          type="button"
          className={styles.switch}
          role="switch"
          aria-checked={markup}
          onClick={() => setMarkup((v) => !v)}
        >
          <span className={styles.switchLabel}>
            {markup ? "Edits showing" : "Clean copy"}
          </span>
          <span className={styles.switchTrack} aria-hidden="true">
            <span className={styles.switchThumb} />
          </span>
        </button>
      </header>

      <main id="top">
        <Hero />
        <Decisions />
        <History />
        <Shelf />
        <Contact />
      </main>
    </div>
  );
}

/* ─────────── HERO ─────────── */

function Hero() {
  return (
    <section className={styles.hero}>
      <div className={styles.wrap}>
        <p className={styles.kicker}>
          {profile.location} <span aria-hidden="true">/</span> Working draft, edits left in
        </p>

        <h1 className={styles.headline}>
          <span className={styles.line}>Hassan Ansari is a</span>
          <span className={styles.line}>
            <del className={styles.heroCut}>Flutter engineer</del>
            <span className={styles.heroNoteRed} aria-hidden="true">
              six years of it
            </span>
          </span>
          <span className={styles.line}>
            <ins className={styles.heroIns}>
              <span className={styles.caret} aria-hidden="true" />
              product manager
            </ins>{" "}
            who is
          </span>
          <span className={styles.line}>still close to the stack.</span>
        </h1>

        <div className={styles.heroFoot}>
          <p className={styles.lede}>{profile.intro}</p>
          <dl className={styles.facts}>
            <div>
              <dt>Now</dt>
              <dd>{profile.currentRole}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>{profile.availability.message}</dd>
            </div>
            <div>
              <dt>How to read this</dt>
              <dd>
                Red is what got cut. Blue is what stayed. The switch up top
                hides both.
              </dd>
            </div>
          </dl>
        </div>
      </div>
    </section>
  );
}

/* ─────────── DECISIONS ─────────── */

function Decisions() {
  return (
    <section id="decisions" className={styles.section}>
      <div className={styles.wrap}>
        <SectionHead
          mark="§ 1"
          title="Three decisions, with the cuts left in."
          note="Each one had other options on the table. They are still on the page."
        />
        {cases.map((c) => (
          <CaseSheet key={c.id} c={c} />
        ))}
      </div>
    </section>
  );
}

function CaseSheet({ c }: { c: Case }) {
  const rejected = c.options.filter((o) => !o.selected).length;
  return (
    <article className={styles.sheet}>
      <header className={styles.sheetHead}>
        <span className={styles.sheetNo}>{String(c.number).padStart(2, "0")}</span>
        <div>
          <h3 className={styles.sheetTitle}>{c.title}</h3>
          <p className={styles.sheetMeta}>
            {c.meta.role.split(".")[0]} <span aria-hidden="true">·</span> {c.meta.year}
          </p>
        </div>
        <p className={styles.sheetTally}>
          <span className={styles.tallyCut}>{rejected} cut</span>
          <span className={styles.tallyKept}>1 kept</span>
        </p>
      </header>

      <p className={styles.sheetSummary}>{c.summary}</p>

      <ol className={styles.options}>
        {c.options.map((o) => (
          <Option key={o.letter} o={o} />
        ))}
      </ol>

      <div className={styles.after}>
        <div className={styles.outcome}>
          <h4 className={styles.small}>What happened</h4>
          {c.outcome.metrics && (
            <ul className={styles.metrics}>
              {c.outcome.metrics.slice(0, 3).map((m) => (
                <li key={m.label}>
                  <strong>{m.value}</strong>
                  <span>{m.label}</span>
                </li>
              ))}
            </ul>
          )}
          <p>{product(c.outcome.paragraphs[0] as Voiced<string>)}</p>
          <p className={styles.status}>{c.meta.status}</p>
        </div>
        <aside className={styles.redraft}>
          <h4 className={styles.pen}>If I wrote it again</h4>
          <p>{c.reflection.product}</p>
        </aside>
      </div>
    </article>
  );
}

function Option({ o }: { o: OptionRow }) {
  const p = product(o as Voiced<{ label: string; rejection: string }>);
  const t = tech(o as Voiced<{ label: string; rejection: string }>);
  const kept = Boolean(o.selected);
  return (
    <li className={kept ? styles.kept : styles.cut}>
      <span className={styles.letter}>
        {o.letter}
        {kept && (
          <svg className={styles.ring} viewBox="0 0 60 60" aria-hidden="true">
            <path d="M31 5C45 4 56 15 55 30 54 46 42 56 28 55 14 54 4 43 6 28 8 14 18 7 34 8" />
          </svg>
        )}
      </span>
      <div className={styles.optBody}>
        <p className={styles.optLabel}>
          {kept ? p.label : <del>{p.label}</del>}
          {kept && <span className={styles.stet}>stet</span>}
        </p>
        {t && <p className={styles.optTech}>{t.label}</p>}
      </div>
      {!kept && <p className={styles.margin}>{p.rejection}</p>}
    </li>
  );
}

/* ─────────── HISTORY ─────────── */

interface Stint {
  company: string;
  roles: Role[]; // newest first
}

function stints(): Stint[] {
  const out: Stint[] = [];
  for (const role of experience) {
    const last = out[out.length - 1];
    if (last && last.company === role.company) last.roles.push(role);
    else out.push({ company: role.company, roles: [role] });
  }
  return out;
}

function History() {
  return (
    <section id="history" className={styles.section}>
      <div className={styles.wrap}>
        <SectionHead
          mark="§ 2"
          title="Revision history."
          note="Job titles get edited too. The old ones are still true."
        />
        <ul className={styles.history}>
          {stints().map((s) => {
            const current = s.roles[0];
            const earlier = s.roles.slice(1).reverse();
            const from = s.roles[s.roles.length - 1].period.split("–")[0].trim();
            const to = current.period.split("–").pop()?.trim();
            return (
              <li key={s.company + current.period}>
                <p className={styles.histWhen}>
                  {s.roles.length > 1 ? `${from} – ${to}` : current.period}
                </p>
                <div>
                  <p className={styles.histTitle}>
                    {earlier.map((r) => (
                      <del key={r.title}>{r.title}</del>
                    ))}
                    <span>{current.title}</span>
                  </p>
                  <p className={styles.histCo}>{s.company}</p>
                </div>
                <p className={styles.histSum}>{current.productSummary}</p>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/* ─────────── SHELF ─────────── */

function Shelf() {
  const all = projects.flatMap((g) =>
    g.projects.map((p) => ({ ...p, group: g.heading })),
  );
  const dead = all.filter((p) => DEAD.test(p.status)).length;
  return (
    <section id="shelf" className={styles.section}>
      <div className={styles.wrap}>
        <SectionHead
          mark="§ 3"
          title={`${all.length} products built. ${dead} struck.`}
          note="Most portfolios delete the ones that died. These stay on the list."
        />
        <ul className={styles.shelf}>
          {all.map((p) => {
            const gone = DEAD.test(p.status);
            return (
              <li key={p.name} className={gone ? styles.gone : undefined}>
                <p className={styles.shelfName}>
                  {gone ? <del>{p.name}</del> : p.name}
                </p>
                <p className={styles.shelfTag}>{p.tagline}</p>
                <p className={styles.shelfStatus}>{p.status}</p>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/* ─────────── CONTACT ─────────── */

function Contact() {
  const [first, second, third] = philosophy.quote;
  return (
    <section id="contact" className={styles.close}>
      <div className={styles.wrap}>
        <blockquote className={styles.quote}>
          <p>{first}</p>
          <p className={styles.quoteBlue}>{second}</p>
          <p className={styles.quoteSoft}>{third}</p>
        </blockquote>
        <div className={styles.closeRow}>
          <a className={styles.mail} href={`mailto:${profile.email}`}>
            Write to Hassan
            <span aria-hidden="true">→</span>
          </a>
          <ul className={styles.links}>
            <li><a href={profile.socials.linkedin}>LinkedIn</a></li>
            <li><a href={profile.socials.github}>GitHub</a></li>
            <li><a href={profile.socials.pubdev}>file_saver on pub.dev</a></li>
            <li><a href={profile.socials.x}>X</a></li>
          </ul>
        </div>
        <p className={styles.colophon}>
          {profile.name}, {profile.location}. Set in Newsreader. No final draft yet.
        </p>
      </div>
    </section>
  );
}

function SectionHead({ mark, title, note }: { mark: string; title: string; note: string }) {
  return (
    <header className={styles.head}>
      <span className={styles.headMark}>{mark}</span>
      <h2 className={styles.headTitle}>{title}</h2>
      <p className={styles.headNote}>{note}</p>
    </header>
  );
}
