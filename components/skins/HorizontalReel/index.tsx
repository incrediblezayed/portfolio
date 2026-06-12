"use client";

import { MaskLine, useMaskReveal } from "@/components/MaskReveal";
import {
  cases,
  experience,
  philosophy,
  profile,
  projects,
  toolkit,
} from "@/content";
import {
  readCanonical,
  readOptionCanonical,
} from "@/lib/caseVoice";
import type { Case } from "@/lib/types";
import { useScrollProgress } from "@/lib/useScrollProgress";
import type { CSSProperties } from "react";
import styles from "./HorizontalReel.module.css";

const PANEL_COUNT = 7; // 3 cases + Philosophy + Toolkit + Experience + Projects

export function HorizontalReel() {
  const [outerRef, progress] = useScrollProgress<HTMLDivElement>("pin");

  const maxTranslateVw = (PANEL_COUNT - 1) * 100;
  // Clamp defensively — progress is already 0-1 from useScrollProgress but
  // this prevents any overshoot if floating-point drift sneaks in.
  const translateX = Math.max(
    -maxTranslateVw,
    Math.min(0, -progress * maxTranslateVw),
  );

  const activeIndex = Math.min(
    PANEL_COUNT - 1,
    Math.round(progress * (PANEL_COUNT - 1)),
  );

  return (
    <div className={styles.root}>
      <PageHero />
      <div ref={outerRef} className={styles.outer}>
        <div className={styles.sticky}>
          <div
            className={styles.strip}
            style={
              {
                transform: `translateX(${translateX}vw)`,
                // Drives per-panel parallax + depth in CSS (ghost numerals,
                // frame scale/dim) — see .panel / .ghostNum in the module.
                "--strip-p": progress * (PANEL_COUNT - 1),
              } as CSSProperties
            }
          >
            {cases.map((c, i) => (
              <CasePanel key={c.id} caseStudy={c} index={i} />
            ))}
            <PhilosophyPanel index={3} />
            <ToolkitPanel index={4} />
            <ExperiencePanel index={5} />
            <ProjectsPanel index={6} />
          </div>
          <PinCounter
            current={activeIndex + 1}
            total={PANEL_COUNT}
            progress={progress}
          />
        </div>
      </div>
      <PageFooter />
    </div>
  );
}

function PinCounter({
  current,
  total,
  progress,
}: Readonly<{ current: number; total: number; progress: number }>) {
  return (
    <div className={styles.pinCounter} aria-hidden="true">
      <span className={styles.pinCounterIndex}>
        {String(current).padStart(2, "0")} / {String(total).padStart(2, "0")}
      </span>
      <div
        className={styles.pinCounterTrack}
        style={{ "--p": `${progress * 100}%` } as CSSProperties}
      />
    </div>
  );
}

/* ─────────── Page hero (regular flow, before .outer so view-timeline activates on entry) ─────────── */

function PageHero() {
  return (
    <header className={styles.pageHero}>
      <p className={styles.panelEyebrow}>
        {profile.location} · {profile.currentRole}
      </p>
      <h1 className={styles.heroName}>{profile.name}</h1>
      <p className={styles.heroTagline}>{profile.tagline}</p>
      <p className={styles.heroIntro}>{profile.intro}</p>
      <p className={styles.heroAvailability}>
        {profile.availability.message.toLowerCase()}
      </p>
      <ul className={styles.socials}>
        <li>
          <a href={`mailto:${profile.email}`}>email</a>
        </li>
        <li>
          <a href={profile.socials.linkedin} target="_blank" rel="noreferrer">
            linkedin
          </a>
        </li>
        <li>
          <a href={profile.socials.github} target="_blank" rel="noreferrer">
            github
          </a>
        </li>
        <li>
          <a href={profile.socials.x} target="_blank" rel="noreferrer">
            x
          </a>
        </li>
      </ul>
      <p className={styles.scrollHint} aria-hidden="true">
        scroll ↓ — camera pans →
      </p>
    </header>
  );
}

function PageFooter() {
  const ref = useMaskReveal<HTMLElement>();
  return (
    <footer ref={ref} className={styles.pageFooter}>
      <p className={styles.footerEyebrow}>
        <MaskLine>End reel.</MaskLine>
      </p>
      <h2 className={styles.footerTitle}>
        <MaskLine>Let&apos;s talk.</MaskLine>
      </h2>
      <p className={styles.footerEmail}>
        <MaskLine>
          <a href={`mailto:${profile.email}`}>{profile.email}</a>
        </MaskLine>
      </p>
      <ul className={styles.socials}>
        <li>
          <a href={profile.socials.linkedin} target="_blank" rel="noreferrer">
            linkedin
          </a>
        </li>
        <li>
          <a href={profile.socials.github} target="_blank" rel="noreferrer">
            github
          </a>
        </li>
        <li>
          <a href={profile.socials.x} target="_blank" rel="noreferrer">
            x
          </a>
        </li>
      </ul>
    </footer>
  );
}

/* ─────────── Strip-internal panels ─────────── */

/** Giant outlined frame numeral behind each panel; parallax-lags the pan. */
function GhostNum({ index }: Readonly<{ index: number }>) {
  return (
    <span className={styles.ghostNum} aria-hidden="true">
      {String(index + 1).padStart(2, "0")}
    </span>
  );
}

function CasePanel({
  caseStudy,
  index,
}: Readonly<{ caseStudy: Case; index: number }>) {
  const number = String(caseStudy.number).padStart(2, "0");
  const chosen = caseStudy.options.find((o) => o.selected);
  const chosenLabel = chosen ? readOptionCanonical(chosen).label : null;
  const betIntro = caseStudy.bet.intro
    ? readCanonical(caseStudy.bet.intro)
    : caseStudy.summary;
  const firstOutcome = caseStudy.outcome.paragraphs[0];
  const outcomeLede = firstOutcome ? readCanonical(firstOutcome) : "";
  const metrics = caseStudy.outcome.metrics ?? [];
  const panelStyle = {
    ...(caseStudy.brand
      ? { "--case-accent": caseStudy.brand.primary }
      : undefined),
    "--i": index,
  } as React.CSSProperties;
  return (
    <section
      className={`${styles.panel} ${styles.casePanel}`}
      style={panelStyle}
    >
      <GhostNum index={index} />
      <header className={styles.caseHead}>
        <p className={styles.caseNumber}>Case {number}</p>
        <h2 className={styles.caseTitle}>{caseStudy.title}</h2>
        <p className={styles.caseStatus}>{caseStudy.meta.status}</p>
      </header>
      <div className={styles.caseGrid}>
        <div className={styles.caseLeft}>
          <p className={styles.caseSummary}>{caseStudy.summary}</p>
          <p className={styles.caseStack}>
            <span className={styles.metaTag}>Stack</span> {caseStudy.meta.stack}
          </p>
        </div>
        <div className={styles.caseRight}>
          {chosenLabel ? (
            <div className={styles.betBlock}>
              <p className={styles.betEyebrow}>The Bet</p>
              <p className={styles.betLabel}>{chosenLabel}</p>
              <p className={styles.betIntro}>{betIntro}</p>
            </div>
          ) : null}
          <div className={styles.outcomeBlock}>
            <p className={styles.outcomeEyebrow}>Outcome</p>
            <p className={styles.outcomeLede}>{outcomeLede}</p>
            {metrics.length > 0 ? (
              <ul className={styles.metricsRow}>
                {metrics.map((m) => (
                  <li key={m.label}>
                    <span className={styles.metricValue}>{m.value}</span>
                    <span className={styles.metricLabel}>{m.label}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}

function PhilosophyPanel({ index }: Readonly<{ index: number }>) {
  return (
    <section
      className={`${styles.panel} ${styles.philosophyPanel}`}
      style={{ "--i": index } as CSSProperties}
    >
      <GhostNum index={index} />
      <p className={styles.panelEyebrow}>Philosophy</p>
      <div className={styles.philosophyLines}>
        {philosophy.quote.map((line, i) => (
          <p
            key={line}
            className={
              i === 1 ? styles.philosophyLineAccent : styles.philosophyLine
            }
          >
            {line}
          </p>
        ))}
      </div>
      <p className={styles.philosophyAttribution}>— {profile.name}</p>
    </section>
  );
}

function ToolkitPanel({ index }: Readonly<{ index: number }>) {
  return (
    <section
      className={`${styles.panel} ${styles.toolkitPanel}`}
      style={{ "--i": index } as CSSProperties}
    >
      <GhostNum index={index} />
      <header className={styles.panelHead}>
        <p className={styles.panelEyebrow}>Toolkit</p>
        <h2 className={styles.panelTitle}>What I reach for</h2>
      </header>
      <div className={styles.toolkitGrid}>
        <div>
          <h3 className={styles.toolkitColHead}>Engineering</h3>
          <ul className={styles.engineeringList}>
            {toolkit.engineering.map((g) => (
              <li key={g.category} className={styles.engineeringGroup}>
                <p className={styles.engineeringCategory}>{g.category}</p>
                <p className={styles.engineeringItems}>{g.items.join(" · ")}</p>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className={styles.toolkitColHead}>Product</h3>
          <ul className={styles.productList}>
            {toolkit.product.map((p) => (
              <li key={p.category} className={styles.productEntry}>
                <p className={styles.productHead}>
                  <span className={styles.productCategory}>{p.category}</span>{" "}
                  · {p.headline}
                </p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function ExperiencePanel({ index }: Readonly<{ index: number }>) {
  return (
    <section
      className={`${styles.panel} ${styles.experiencePanel}`}
      style={{ "--i": index } as CSSProperties}
    >
      <GhostNum index={index} />
      <header className={styles.panelHead}>
        <p className={styles.panelEyebrow}>Experience</p>
        <h2 className={styles.panelTitle}>Career so far</h2>
      </header>
      <ol className={styles.experienceList}>
        {experience.map((role, i) => (
          <li key={`${role.company}-${i}`} className={styles.experienceRow}>
            <p className={styles.experiencePeriod}>{role.period}</p>
            <p className={styles.experienceTitle}>{role.title}</p>
            <p className={styles.experienceCompany}>{role.company}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function ProjectsPanel({ index }: Readonly<{ index: number }>) {
  return (
    <section
      className={`${styles.panel} ${styles.projectsPanel}`}
      style={{ "--i": index } as CSSProperties}
    >
      <GhostNum index={index} />
      <header className={styles.panelHead}>
        <p className={styles.panelEyebrow}>Projects</p>
        <h2 className={styles.panelTitle}>Shipped, scaffolded, sunsetted</h2>
      </header>
      <div className={styles.projectGroups}>
        {projects.map((g) => (
          <div key={g.heading} className={styles.projectGroup}>
            <h3 className={styles.projectGroupHead}>{g.heading}</h3>
            <ul className={styles.projectList}>
              {g.projects.map((p) => (
                <li key={p.name} className={styles.projectChip}>
                  <span className={styles.projectName}>{p.name}</span>
                  <span className={styles.projectTagline}>{p.tagline}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

