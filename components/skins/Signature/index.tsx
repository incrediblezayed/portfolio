"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import type { CSSProperties, ReactNode } from "react";
import {
  cases,
  education,
  experience,
  philosophy,
  profile,
  projects,
  toolkit,
} from "@/content";
import {
  readCanonical,
  readCanonicalParagraphs,
  readOptionCanonical,
} from "@/lib/caseVoice";
import type { Case, OptionRow, Role } from "@/lib/types";
import styles from "./Signature.module.css";

/* ─────────────────────────────────────────────────────────────
   Signature — the flagship skin.
   Warm gallery paper, Fraunces ink, one evergreen accent.
   Motion is scroll-driven and quiet: masked line-rises, staggered
   fades, a hairline reading-progress bar, scroll-spy case rails.
   No animation libraries — IntersectionObserver + CSS only.
   ───────────────────────────────────────────────────────────── */

export function Signature() {
  return (
    <div className={styles.root}>
      <ProgressHairline />
      <main className={styles.main}>
        <Hero />
        <Philosophy />
        <Cases />
        <Experience />
        <Toolkit />
        <Projects />
        <Contact />
      </main>
    </div>
  );
}

/* ───────────────────────── motion primitives ───────────────────────── */

/** Hairline at the very top of the viewport tracking read progress. */
function ProgressHairline() {
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (globalThis.window === undefined) return;
    let rafId: number | null = null;
    const update = () => {
      rafId = null;
      const el = barRef.current;
      if (!el) return;
      const doc = document.documentElement;
      const total = doc.scrollHeight - globalThis.innerHeight;
      const p = total > 0 ? Math.min(1, Math.max(0, doc.scrollTop / total)) : 0;
      el.style.transform = `scaleX(${p})`;
    };
    const onScroll = () => {
      rafId ??= requestAnimationFrame(update);
    };
    update();
    globalThis.addEventListener("scroll", onScroll, { passive: true });
    globalThis.addEventListener("resize", onScroll);
    return () => {
      globalThis.removeEventListener("scroll", onScroll);
      globalThis.removeEventListener("resize", onScroll);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div className={styles.progressTrack} aria-hidden="true">
      <div ref={barRef} className={styles.progressBar} />
    </div>
  );
}

/**
 * Reveals children when they enter the viewport (once). The hidden
 * initial state only applies under `@media (scripting: enabled) and
 * (prefers-reduced-motion: no-preference)` — no JS or reduced motion
 * means the content is simply visible. SEO-safe: SSR HTML is complete.
 */
function Reveal({
  as: Tag = "div",
  className,
  delay = 0,
  children,
}: Readonly<{
  as?: "div" | "section" | "header" | "p" | "li" | "blockquote" | "footer";
  className?: string;
  delay?: number;
  children: ReactNode;
}>) {
  const ref = useRef<HTMLElement | null>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || shown) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShown(true);
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.05 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [shown]);

  return (
    <Tag
      // The union of allowed tags all accept a generic HTMLElement ref.
      ref={ref as React.Ref<never>}
      className={`${styles.reveal} ${shown ? styles.revealShown : ""} ${className ?? ""}`}
      style={delay ? ({ "--d": `${delay}ms` } as CSSProperties) : undefined}
    >
      {children}
    </Tag>
  );
}

/** Section header with a ghost index numeral and masked title rise. */
function SectionHead({
  index,
  eyebrow,
  title,
  kicker,
}: Readonly<{
  index: string;
  eyebrow: string;
  title: string;
  kicker?: string;
}>) {
  return (
    <Reveal as="header" className={styles.sectionHead}>
      <span className={styles.ghostIndex} aria-hidden="true">
        {index}
      </span>
      <p className={styles.eyebrow}>
        <span className={styles.eyebrowIndex}>{index}</span>
        {eyebrow}
      </p>
      <h2 className={styles.sectionTitle}>
        <span className={styles.maskLine}>
          <span className={styles.maskInner}>{title}</span>
        </span>
      </h2>
      {kicker ? <p className={styles.sectionKicker}>{kicker}</p> : null}
    </Reveal>
  );
}

/* ───────────────────────────── hero ───────────────────────────── */

function Hero() {
  const [first, ...rest] = profile.name.split(" ");
  return (
    <header className={styles.hero}>
      <p className={`${styles.heroEyebrow} ${styles.load1}`}>
        {profile.location} · {profile.currentRole}
      </p>
      <h1 className={styles.heroName}>
        <span className={styles.maskLine}>
          <span className={`${styles.maskInner} ${styles.load2}`}>{first}</span>
        </span>
        <span className={styles.maskLine}>
          <span
            className={`${styles.maskInner} ${styles.heroNameAccent} ${styles.load3}`}
          >
            {rest.join(" ")}
          </span>
        </span>
      </h1>
      <p className={`${styles.heroTagline} ${styles.load4}`}>
        {profile.tagline}
      </p>
      <p className={`${styles.heroIntro} ${styles.load5}`}>{profile.intro}</p>
      <div className={`${styles.heroFoot} ${styles.load6}`}>
        <p className={styles.availability}>
          <span className={styles.availabilityDot} aria-hidden="true" />
          {profile.availability.message}
        </p>
        <SocialRow />
      </div>
      <div className={`${styles.scrollCue} ${styles.load6}`} aria-hidden="true">
        <span className={styles.scrollCueLabel}>scroll</span>
        <span className={styles.scrollCueLine} />
      </div>
    </header>
  );
}

function SocialRow() {
  const { socials, email } = profile;
  const links: { label: string; url: string }[] = [
    { label: "Email", url: `mailto:${email}` },
    { label: "LinkedIn", url: socials.linkedin },
    { label: "GitHub", url: socials.github },
    { label: "X", url: socials.x },
    { label: "pub.dev", url: socials.pubdev },
  ];
  return (
    <ul className={styles.socials}>
      {links.map((link) => (
        <li key={link.label}>
          <a
            href={link.url}
            className={styles.socialLink}
            target="_blank"
            rel="noreferrer"
          >
            {link.label}
          </a>
        </li>
      ))}
    </ul>
  );
}

/* ─────────────────────────── philosophy ─────────────────────────── */

function Philosophy() {
  return (
    <section className={styles.philosophy} aria-label="Operating philosophy">
      <blockquote className={styles.philosophyQuote}>
        {philosophy.quote.map((line, i) => (
          <Reveal as="p" key={line} delay={i * 120}>
            <span
              className={
                i === 1 ? styles.philosophyAccent : styles.philosophyLine
              }
            >
              {line}
            </span>
          </Reveal>
        ))}
      </blockquote>
    </section>
  );
}

/* ───────────────────────────── cases ───────────────────────────── */

const CASE_SECTIONS = [
  "Problem",
  "Options",
  "Bet",
  "Outcome",
  "Reflection",
] as const;
type CaseSectionLabel = (typeof CASE_SECTIONS)[number];

function Cases() {
  return (
    <section className={styles.cases} aria-label="Case studies">
      <SectionHead
        index="01"
        eyebrow="Case studies"
        title="Three decisions, written down."
        kicker="Each case centers on one pivotal bet. Supporting decisions live inside Outcome and Reflection."
      />
      <div className={styles.casesList}>
        {cases.map((c) => (
          <CasePlate key={c.id} caseStudy={c} />
        ))}
      </div>
    </section>
  );
}

function CasePlate({ caseStudy: c }: Readonly<{ caseStudy: Case }>) {
  const accentStyle = c.brand
    ? ({ "--case-accent": c.brand.primary } as CSSProperties)
    : undefined;

  const [active, setActive] = useState<CaseSectionLabel>("Problem");
  const blockRefs = useRef(
    new Map<CaseSectionLabel, HTMLElement>(),
  );

  const registerBlock = useCallback(
    (label: CaseSectionLabel) => (node: HTMLElement | null) => {
      if (node) blockRefs.current.set(label, node);
      else blockRefs.current.delete(label);
    },
    [],
  );

  /* Scroll-spy: highlight the rail label of the section crossing the
     upper-middle band of the viewport. */
  useEffect(() => {
    const entriesMap = new Map<Element, CaseSectionLabel>();
    blockRefs.current.forEach((el, label) => entriesMap.set(el, label));
    if (entriesMap.size === 0) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const label = entriesMap.get(entry.target);
          if (label) setActive(label);
        }
      },
      { rootMargin: "-35% 0px -55% 0px", threshold: 0 },
    );
    entriesMap.forEach((_, el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  return (
    <article className={styles.case} id={c.id} style={accentStyle}>
      <Reveal as="header" className={styles.caseHead}>
        <p className={styles.caseNumber}>
          Case {String(c.number).padStart(2, "0")}
        </p>
        <h3 className={styles.caseTitle}>
          <span className={styles.maskLine}>
            <span className={styles.maskInner}>{c.title}</span>
          </span>
        </h3>
        <ul className={styles.caseMeta}>
          <li>{c.meta.year}</li>
          <li>{c.meta.duration}</li>
          <li>{c.meta.role}</li>
          <li className={styles.caseMetaStatus}>{c.meta.status}</li>
        </ul>
        <p className={styles.caseStack}>{c.meta.stack}</p>
        <p className={styles.caseSummary}>{c.summary}</p>
      </Reveal>

      <div className={styles.caseBody}>
        <nav className={styles.caseRail} aria-label={`${c.title} sections`}>
          <ul>
            {CASE_SECTIONS.map((label) => (
              <li key={label}>
                <a
                  href={`#${c.id}-${label.toLowerCase()}`}
                  className={`${styles.railLink} ${
                    active === label ? styles.railLinkActive : ""
                  }`}
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className={styles.caseSections}>
          <CaseBlock
            label="Problem"
            caseId={c.id}
            registerRef={registerBlock("Problem")}
          >
            <ProblemBlock problem={c.problem} />
          </CaseBlock>
          <CaseBlock
            label="Options"
            caseId={c.id}
            registerRef={registerBlock("Options")}
          >
            <OptionsList options={c.options} />
          </CaseBlock>
          <CaseBlock label="Bet" caseId={c.id} registerRef={registerBlock("Bet")}>
            <BetBlock bet={c.bet} />
          </CaseBlock>
          <CaseBlock
            label="Outcome"
            caseId={c.id}
            registerRef={registerBlock("Outcome")}
          >
            <OutcomeBlock outcome={c.outcome} />
          </CaseBlock>
          <CaseBlock
            label="Reflection"
            caseId={c.id}
            registerRef={registerBlock("Reflection")}
          >
            <ReflectionBlock reflection={c.reflection} />
          </CaseBlock>
        </div>
      </div>
    </article>
  );
}

function CaseBlock({
  label,
  caseId,
  registerRef,
  children,
}: Readonly<{
  label: CaseSectionLabel;
  caseId: string;
  registerRef: (node: HTMLElement | null) => void;
  children: ReactNode;
}>) {
  return (
    <section
      ref={registerRef}
      id={`${caseId}-${label.toLowerCase()}`}
      className={styles.caseBlock}
    >
      <Reveal>
        <h4 className={styles.caseBlockLabel}>{label}</h4>
        <div className={styles.caseBlockBody}>{children}</div>
      </Reveal>
    </section>
  );
}

function ProblemBlock({ problem }: Readonly<{ problem: Case["problem"] }>) {
  return (
    <>
      {problem.intro ? <p>{readCanonical(problem.intro)}</p> : null}
      {problem.items?.length ? (
        <ol className={styles.problemList}>
          {problem.items.map((item, i) => (
            <li key={item.label}>
              <span className={styles.problemIndex} aria-hidden="true">
                {String(i + 1).padStart(2, "0")}
              </span>
              <span className={styles.problemBody}>
                <span className={styles.problemLabel}>{item.label}</span>
                {readCanonical(item)}
              </span>
            </li>
          ))}
        </ol>
      ) : null}
      {problem.paragraphs
        ?.flatMap((p) => readCanonicalParagraphs(p))
        .map((p) => <p key={p}>{p}</p>)}
    </>
  );
}

function OptionsList({ options }: Readonly<{ options: OptionRow[] }>) {
  return (
    <ul className={styles.options}>
      {options.map((opt) => {
        const chosen = opt.selected ?? false;
        const option = readOptionCanonical(opt);
        return (
          <li
            key={opt.letter}
            className={`${styles.option} ${chosen ? styles.optionChosen : ""}`}
          >
            <span className={styles.optionLetter} aria-hidden="true">
              {opt.letter}
            </span>
            <div className={styles.optionBody}>
              <p className={styles.optionLabel}>
                {option.label}
                {chosen ? (
                  <span className={styles.optionTag}>chosen</span>
                ) : null}
              </p>
              <p className={styles.optionRejection}>{option.rejection}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function BetBlock({ bet }: Readonly<{ bet: Case["bet"] }>) {
  return (
    <>
      {bet.intro ? (
        <p className={styles.betIntro}>{readCanonical(bet.intro)}</p>
      ) : null}
      {bet.sections?.map((section) => {
        const paragraphs = readCanonicalParagraphs(section);
        return (
          <div key={section.heading} className={styles.betSection}>
            <h5 className={styles.betHeading}>{section.heading}</h5>
            {paragraphs.length > 1 ? (
              <ul className={styles.betList}>
                {paragraphs.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            ) : (
              <p>{paragraphs[0]}</p>
            )}
          </div>
        );
      })}
    </>
  );
}

function OutcomeBlock({ outcome }: Readonly<{ outcome: Case["outcome"] }>) {
  return (
    <>
      {outcome.metrics?.length ? (
        <ul className={styles.metrics}>
          {outcome.metrics.map((m, i) => (
            <Reveal as="li" key={m.label} delay={i * 90}>
              <span className={styles.metricValue}>{m.value}</span>
              <span className={styles.metricLabel}>{m.label}</span>
            </Reveal>
          ))}
        </ul>
      ) : null}
      {outcome.paragraphs
        .flatMap((p) => readCanonicalParagraphs(p))
        .map((p) => <p key={p}>{p}</p>)}
    </>
  );
}

function ReflectionBlock({
  reflection,
}: Readonly<{ reflection: Case["reflection"] }>) {
  return (
    <div className={styles.reflection}>
      <blockquote className={styles.reflectionPrimary}>
        <p>{reflection.product}</p>
        <cite className={styles.reflectionCite}>product — ownership</cite>
      </blockquote>
      <blockquote className={styles.reflectionSecondary}>
        <p>{reflection.engineering}</p>
        <cite className={styles.reflectionCite}>
          engineering — process learning
        </cite>
      </blockquote>
    </div>
  );
}

/* ─────────────────────────── experience ─────────────────────────── */

function Experience() {
  return (
    <section className={styles.section} aria-label="Experience">
      <SectionHead
        index="02"
        eyebrow="Experience"
        title="Six years across startup chaos and enterprise structure."
      />
      <ol className={styles.timeline}>
        {experience.map((role, i) => (
          <TimelineRow key={`${role.company}-${role.period}`} role={role} index={i} />
        ))}
      </ol>
      <Reveal className={styles.education}>
        {education.map((ed) => (
          <p key={ed.institution} className={styles.educationRow}>
            <span className={styles.educationLabel}>Education</span>
            {ed.qualification} · {ed.institution} · {ed.period}
          </p>
        ))}
      </Reveal>
    </section>
  );
}

function TimelineRow({
  role,
  index,
}: Readonly<{ role: Role; index: number }>) {
  return (
    <Reveal as="li" className={styles.timelineRow} delay={Math.min(index, 3) * 60}>
      <p className={styles.timelinePeriod}>{role.period}</p>
      <div className={styles.timelineBody}>
        <h3 className={styles.timelineTitle}>
          {role.title}
          <span className={styles.timelineCompany}> · {role.company}</span>
        </h3>
        <p className={styles.timelineDescription}>{role.description}</p>
        {role.subProducts?.length ? (
          <ul className={styles.subProducts}>
            {role.subProducts.map((sub) => (
              <li key={sub.product}>
                <span className={styles.subProductName}>
                  {sub.product}{" "}
                  <span className={styles.subProductPeriod}>
                    ({sub.period})
                  </span>
                </span>
                <span className={styles.subProductBody}>{sub.description}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Reveal>
  );
}

/* ───────────────────────────── toolkit ───────────────────────────── */

function Toolkit() {
  return (
    <section className={styles.section} aria-label="Toolkit">
      <SectionHead
        index="03"
        eyebrow="Toolkit"
        title="What I actually use, not what I aspire to claim."
      />
      <div className={styles.toolkitGrid}>
        <div>
          <h3 className={styles.toolkitColumn}>Engineering</h3>
          <dl className={styles.engineering}>
            {toolkit.engineering.map((group, i) => (
              <Reveal key={group.category} delay={Math.min(i, 4) * 50}>
                <div className={styles.engineeringRow}>
                  <dt>{group.category}</dt>
                  <dd>{group.items.join(" · ")}</dd>
                </div>
              </Reveal>
            ))}
          </dl>
        </div>
        <div>
          <h3 className={styles.toolkitColumn}>Product</h3>
          <ul className={styles.productList}>
            {toolkit.product.map((entry, i) => (
              <Reveal as="li" key={entry.category} delay={Math.min(i, 4) * 50}>
                <p className={styles.productCategory}>{entry.category}</p>
                <p className={styles.productHeadline}>{entry.headline}</p>
                <p className={styles.productBody}>{entry.body}</p>
              </Reveal>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

/* ───────────────────────────── projects ───────────────────────────── */

function Projects() {
  return (
    <section className={styles.section} aria-label="Other projects">
      <SectionHead
        index="04"
        eyebrow="Selected ships"
        title="The breadth behind the case studies."
        kicker="One line each — what shipped, on what stack, and where it stands."
      />
      <div className={styles.projectGroups}>
        {projects.map((group) => (
          <div key={group.heading} className={styles.projectGroup}>
            <Reveal as="p" className={styles.projectGroupHeading}>
              {group.heading}
            </Reveal>
            <ul className={styles.projectList}>
              {group.projects.map((p, i) => (
                <Reveal as="li" key={p.name} delay={Math.min(i, 4) * 50}>
                  <div className={styles.projectRow}>
                    <p className={styles.projectName}>
                      {p.name} <em>— {p.tagline}</em>
                    </p>
                    <p className={styles.projectDescription}>{p.description}</p>
                    <p className={styles.projectMeta}>
                      <span>{p.stack}</span>
                      <span className={styles.projectStatus}>{p.status}</span>
                    </p>
                  </div>
                </Reveal>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ───────────────────────────── contact ───────────────────────────── */

/**
 * Giant marquee whose drift speed reacts to scroll velocity — the faster
 * you scroll, the faster (and slightly skewed) the name flows. Pure rAF,
 * no animation library. Disabled entirely under reduced motion (a static
 * single line renders instead).
 */
function VelocityMarquee() {
  const trackRef = useRef<HTMLDivElement>(null);
  const [moving, setMoving] = useState(false);

  useEffect(() => {
    if (globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    setMoving(true);
    let rafId = 0;
    let x = 0;
    let lastY = globalThis.scrollY;
    let vel = 0;

    const tick = () => {
      const el = trackRef.current;
      if (el) {
        const y = globalThis.scrollY;
        const dy = y - lastY;
        lastY = y;
        // Smooth the velocity so the marquee eases instead of jittering.
        vel += (Math.min(Math.abs(dy), 80) - vel) * 0.06;
        x -= 0.8 + vel * 0.16;
        const half = el.scrollWidth / 2;
        if (half > 0 && -x >= half) x += half;
        const skew = Math.min(vel * 0.08, 4);
        el.style.transform = `translate3d(${x}px, 0, 0) skewX(${-skew}deg)`;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const [first, ...rest] = profile.name.split(" ");
  const phrase = (
    <>
      <span className={styles.marqueeOutline}>{first}</span>
      <span className={styles.marqueeFill}>{rest.join(" ")}</span>
    </>
  );

  return (
    <div className={styles.marquee} aria-hidden="true">
      <div
        ref={trackRef}
        className={`${styles.marqueeTrack} ${moving ? "" : styles.marqueeStatic}`}
      >
        {Array.from({ length: 4 }, (_, i) => (
          <span key={i} className={styles.marqueeGroup}>
            {phrase}
          </span>
        ))}
      </div>
    </div>
  );
}

function Contact() {
  return (
    <footer className={styles.contact}>
      <VelocityMarquee />
      <Reveal>
        <p className={styles.eyebrow}>
          <span className={styles.eyebrowIndex}>05</span>Contact
        </p>
        <h2 className={styles.contactTitle}>
          <span className={styles.maskLine}>
            <span className={styles.maskInner}>Let&rsquo;s talk.</span>
          </span>
        </h2>
        <a href={`mailto:${profile.email}`} className={styles.contactEmail}>
          {profile.email}
        </a>
        <div className={styles.contactFoot}>
          <SocialRow />
          <p className={styles.colophon}>
            © {new Date().getFullYear()} {profile.name} · Same content in
            every skin — press <kbd>⌘K</kbd> to switch.
          </p>
        </div>
      </Reveal>
    </footer>
  );
}
