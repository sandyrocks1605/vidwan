"use client";

import Link from "next/link";
import { type CSSProperties, useEffect, useRef, useState } from "react";

import PointerEffects from "@/components/PointerEffects";

import styles from "./page.module.css";

const heroLetters = ["V", "I", "D", "W", "A", "N"];

const navLinks = [
  { label: "The practice", href: "#practice" },
  { label: "The method", href: "#method" },
  { label: "Programs", href: "#programs" },
  { label: "Questions", href: "#faq" },
];

const stages = [
  {
    number: "01",
    title: "Research",
    subtitle: "Know what matters.",
    description:
      "Start with the issue, the evidence and the people affected. Learn how to separate strong sources from noise and build a position you can stand behind.",
    actions: ["Frame the issue", "Test the evidence", "Shape a position"],
  },
  {
    number: "02",
    title: "Speak",
    subtitle: "Make the point land.",
    description:
      "Turn preparation into presence. Shape a clear opening, choose the right detail and communicate your thinking so others can follow it.",
    actions: ["Find the central idea", "Structure your speech", "Speak with intent"],
  },
  {
    number: "03",
    title: "Debate",
    subtitle: "Challenge ideas, with purpose.",
    description:
      "Listen closely, spot the logic and respond to the argument in front of you. Strong debate makes room for better thinking.",
    actions: ["Listen for the claim", "Build a reasoned response", "Defend your position"],
  },
  {
    number: "04",
    title: "Negotiate",
    subtitle: "Move toward common ground.",
    description:
      "Understand what different people need, build trust and turn competing positions into practical ways forward.",
    actions: ["Read the room", "Find shared interests", "Work toward resolution"],
  },
  {
    number: "05",
    title: "Lead",
    subtitle: "Help the room move forward.",
    description:
      "Bring research, communication and judgment together. Leadership is the work of giving a group direction and helping people act.",
    actions: ["Set a clear direction", "Invite perspectives", "Move the work forward"],
  },
];

const chapters = [
  {
    number: "01",
    kicker: "START WITH THE WORLD",
    title: "Every position begins with a question.",
    description:
      "Look past the headline. Find the people, interests and history shaping the issue before deciding what you believe.",
    note: "THE ISSUE / IN CONTEXT",
    artifact: "DELEGATE BRIEF / 01",
    artifactTitle: "Start with the issue.",
    artifactLines: ["People affected", "Evidence to test", "Position to shape"],
  },
  {
    number: "02",
    kicker: "FOLLOW THE EVIDENCE",
    title: "Turn noise into a point of view.",
    description:
      "Compare sources, notice what is missing and build a position that can hold up when someone asks the next question.",
    note: "THE POSITION / WITH EVIDENCE",
    artifact: "SOURCE NOTES / 02",
    artifactTitle: "Follow the evidence.",
    artifactLines: ["Compare sources", "Note what is absent", "Keep what holds up"],
  },
  {
    number: "03",
    kicker: "ENTER THE ROOM",
    title: "Preparation gives your voice direction.",
    description:
      "The first speech is only a beginning. Listen, make your case and stay open to the idea that shifts the room.",
    note: "THE FLOOR / YOUR VOICE",
    artifact: "SPEAKING NOTES / 03",
    artifactTitle: "Make the point land.",
    artifactLines: ["One clear claim", "A detail that matters", "Room for response"],
  },
  {
    number: "04",
    kicker: "MOVE IDEAS FORWARD",
    title: "Good leadership leaves room for others.",
    description:
      "Bring different perspectives into the work and turn discussion into a way forward that more people can stand behind.",
    note: "THE ROOM / A WAY FORWARD",
    artifact: "WORKING PAPER / 04",
    artifactTitle: "Build the next step.",
    artifactLines: ["Shared interests", "Language everyone owns", "A way forward"],
  },
];

const programs = [
  {
    number: "01",
    title: "Model United Nations",
    text: "Research global issues, represent a position and work with other delegates toward resolution.",
    tag: "UNDERSTAND · REPRESENT · RESOLVE",
  },
  {
    number: "02",
    title: "Debate",
    text: "Build arguments, examine opposing ideas and make a reasoned case with confidence.",
    tag: "LISTEN · REASON · RESPOND",
  },
  {
    number: "03",
    title: "Leadership",
    text: "Practice the communication, collaboration and judgment that help groups move forward.",
    tag: "CONNECT · DECIDE · LEAD",
  },
];

const capabilities = [
  { number: "01", title: "Research", text: "Find the evidence and context behind an issue." },
  { number: "02", title: "Structured thinking", text: "Turn a complicated topic into a clear position." },
  { number: "03", title: "Public speaking", text: "Communicate with clarity when people are listening." },
  { number: "04", title: "Critical listening", text: "Respond to ideas thoughtfully, not automatically." },
  { number: "05", title: "Negotiation", text: "Find workable solutions across different viewpoints." },
  { number: "06", title: "Leadership", text: "Help a team make decisions and move together." },
];

const questions = [
  {
    question: "What is Model United Nations?",
    answer:
      "Model United Nations is a learning simulation where students represent countries, research international issues, debate different approaches and work together on resolutions.",
  },
  {
    question: "Do I need experience to get started?",
    answer:
      "No. Vidwan offers beginner, intermediate and advanced MUN tracks. If you are not sure which one fits, choose “I’m not sure yet” when you register.",
  },
  {
    question: "What does Vidwan help students learn?",
    answer:
      "The focus is on research, structured thinking, public speaking, debate, negotiation and leadership — the skills behind a strong performance.",
  },
  {
    question: "Is Vidwan only for MUN?",
    answer:
      "No. The learning experience also covers debate and leadership, with skills that are useful well beyond a conference room.",
  },
];

function Arrow({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M2.5 8h10M8.5 4l4 4-4 4" />
    </svg>
  );
}

function HeroWord() {
  const ref = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const word = ref.current;
    if (!word) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let frame = 0;
    let nextX = 0;
    let nextY = 0;

    const apply = () => {
      frame = 0;
      word.style.setProperty("--tilt-x", `${(-nextY * 2.4).toFixed(2)}deg`);
      word.style.setProperty("--tilt-y", `${(nextX * 3.2).toFixed(2)}deg`);
    };

    const onMove = (event: PointerEvent) => {
      const bounds = word.getBoundingClientRect();
      nextX = (event.clientX - bounds.left) / bounds.width - 0.5;
      nextY = (event.clientY - bounds.top) / bounds.height - 0.5;
      if (!frame) frame = window.requestAnimationFrame(apply);
    };

    const reset = () => {
      if (frame) {
        window.cancelAnimationFrame(frame);
        frame = 0;
      }
      word.style.setProperty("--tilt-x", "0deg");
      word.style.setProperty("--tilt-y", "0deg");
    };

    word.addEventListener("pointermove", onMove);
    word.addEventListener("pointerleave", reset);

    return () => {
      word.removeEventListener("pointermove", onMove);
      word.removeEventListener("pointerleave", reset);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <h1 className={styles.heroWord} id="hero-title" aria-label="Vidwan" ref={ref}>
      {heroLetters.map((letter, index) => (
        <span
          className={styles.letter}
          aria-hidden="true"
          key={`${letter}-${index}`}
          style={{ "--i": index } as CSSProperties}
        >
          <span>{letter}</span>
        </span>
      ))}
    </h1>
  );
}

function Wordmark({ tagline = true }: { tagline?: boolean }) {
  return (
    <span className={styles.wordmark}>
      <span className={styles.wordmarkName}>VIDWAN</span>
      {tagline && (
        <>
          <span className={styles.wordmarkRule} aria-hidden="true" />
          <span className={styles.wordmarkTagline}>Think · Speak · Lead</span>
        </>
      )}
    </span>
  );
}

function PracticeExperience() {
  const [active, setActive] = useState(0);
  const activeRef = useRef(0);
  const runwayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const runway = runwayRef.current;
    if (!runway) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let request = 0;

    const update = () => {
      request = 0;
      const bounds = runway.getBoundingClientRect();
      const distance = Math.max(1, runway.offsetHeight - window.innerHeight);
      const progress = Math.min(1, Math.max(0, -bounds.top / distance));
      const index = Math.min(chapters.length - 1, Math.floor(progress * chapters.length));

      if (index !== activeRef.current) {
        activeRef.current = index;
        setActive(index);
      }
    };

    const schedule = () => {
      if (!request) request = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);

    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (request) window.cancelAnimationFrame(request);
    };
  }, []);

  return (
    <section className={styles.practice} id="practice" aria-labelledby="practice-title">
      <div className={styles.wrap}>
        <div className={styles.practiceHead} data-reveal>
          <div>
            <p className={styles.sectionLabel}>
              <b>02</b>
              <i aria-hidden="true" />
              Inside a delegate’s day
            </p>
            <h2 className={styles.sectionTitle} id="practice-title">
              Ideas change <span>in the room.</span>
            </h2>
          </div>
          <p className={styles.practiceNote}>
            One issue. Four moments. Stay with the work as it moves from the page into the room.
          </p>
        </div>
      </div>

      <div className={styles.runway} ref={runwayRef}>
        <div className={styles.stickyStage}>
          <div className={styles.wrap}>
            <div className={styles.stageFrame}>
              <div className={styles.chapters}>
                {chapters.map((chapter, index) => (
                  <article
                    className={styles.chapter}
                    data-active={index === active}
                    key={chapter.number}
                  >
                    <div className={styles.chapterText}>
                      <p className={styles.chapterKicker}>
                        <span>{chapter.number}</span>
                        <i aria-hidden="true" />
                        {chapter.kicker}
                      </p>
                      <h3>{chapter.title}</h3>
                      <p className={styles.chapterDescription}>{chapter.description}</p>
                      <span className={styles.chapterNote}>{chapter.note}</span>
                    </div>

                    <aside className={styles.artifact} aria-hidden="true">
                      <div className={styles.artifactHead}>
                        <span>{chapter.artifact}</span>
                        <span>↗</span>
                      </div>
                      <p className={styles.artifactTitle}>{chapter.artifactTitle}</p>
                      <div className={styles.artifactLines}>
                        {chapter.artifactLines.map((line, lineIndex) => (
                          <p key={line}>
                            <span>0{lineIndex + 1}</span>
                            {line}
                            <i />
                          </p>
                        ))}
                      </div>
                      <div className={styles.artifactFoot}>
                        <span>VIDWAN / PRACTICE</span>
                        <span>{chapter.number}</span>
                      </div>
                    </aside>
                  </article>
                ))}
              </div>

              <div className={styles.stageMeta}>
                <div className={styles.stageTicks} aria-hidden="true">
                  {chapters.map((chapter, index) => (
                    <span data-active={index <= active} key={chapter.number} />
                  ))}
                </div>
                <p>
                  <span>{chapters[active].number}</span>
                  <i>/</i>
                  04
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function HomePage() {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeStage, setActiveStage] = useState(0);
  const siteRef = useRef<HTMLElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const heroRef = useRef<HTMLElement>(null);
  const stage = stages[activeStage];

  useEffect(() => {
    const root = siteRef.current;
    if (!root) return;

    const targets = root.querySelectorAll<HTMLElement>("[data-reveal]");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reduced || !("IntersectionObserver" in window)) {
      targets.forEach((target) => target.setAttribute("data-revealed", "true"));
      return;
    }

    root.setAttribute("data-motion-ready", "true");
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.setAttribute("data-revealed", "true");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: "0px 0px -8% 0px" }
    );

    targets.forEach((target) => observer.observe(target));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;

    let span = 1;
    let settled = false;

    const measure = () => {
      span = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    };

    const update = () => {
      const top = window.scrollY;
      header.style.setProperty("--scroll-progress", Math.min(1, top / span).toFixed(4));

      const next = top > 24;
      if (next !== settled) {
        settled = next;
        setScrolled(next);
      }
    };

    const onResize = () => {
      measure();
      update();
    };

    measure();
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", onResize);

    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  useEffect(() => {
    const hero = heroRef.current;
    if (!hero) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let frame = 0;

    const update = () => {
      frame = 0;
      const bounds = hero.getBoundingClientRect();
      const height = Math.max(1, hero.offsetHeight);
      const progress = Math.min(1, Math.max(0, -bounds.top / height));
      hero.style.setProperty("--hero-scroll", progress.toFixed(4));
    };

    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);

    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    document.body.style.overflow = menuOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [menuOpen]);

  return (
    <main className={styles.site} ref={siteRef}>
      <header
        className={styles.header}
        data-scrolled={scrolled}
        data-menu-open={menuOpen}
        ref={headerRef}
      >
        <div className={styles.headerInner}>
          <Link href="/" className={styles.brand} aria-label="Vidwan home">
            <Wordmark />
          </Link>

          <nav className={styles.nav} aria-label="Primary navigation">
            {navLinks.map((link) => (
              <a href={link.href} key={link.href}>
                {link.label}
              </a>
            ))}
          </nav>

          <div className={styles.headerActions}>
            <Link className={styles.signIn} href="/student/login">
              Sign in
            </Link>
            <Link className={styles.headerCta} href="/register" data-magnetic>
              Get started
              <Arrow className={styles.arrow} />
            </Link>
          </div>

          <button
            className={styles.menuToggle}
            type="button"
            aria-label={menuOpen ? "Close navigation" : "Open navigation"}
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation"
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span />
            <span />
          </button>
        </div>
        <span className={styles.scrollProgress} aria-hidden="true" />
      </header>

      {menuOpen && (
        <div className={styles.mobileMenu} id="mobile-navigation">
          <nav aria-label="Mobile navigation">
            {navLinks.map((link) => (
              <a href={link.href} key={link.href} onClick={() => setMenuOpen(false)}>
                {link.label}
              </a>
            ))}
          </nav>
          <div className={styles.mobileActions}>
            <Link href="/student/login" className={styles.mobileSignIn} onClick={() => setMenuOpen(false)}>
              Student sign in
            </Link>
            <Link href="/register" className={styles.headerCta} onClick={() => setMenuOpen(false)}>
              Get started
              <Arrow className={styles.arrow} />
            </Link>
          </div>
        </div>
      )}

      <section className={styles.hero} aria-labelledby="hero-title" ref={heroRef}>
        <div className={styles.wrap}>
          <p className={styles.eyebrow}>
            <span aria-hidden="true" />
            Model United Nations · Debate · Leadership
          </p>

          <div className={styles.heroWordLayer}>
            <HeroWord />
          </div>

          <span className={styles.heroRule} aria-hidden="true" />

          <div className={styles.heroGrid}>
            <div className={styles.heroCopy}>
              <p className={styles.heroStatement}>
                Take the floor.
                <span>Be ready.</span>
              </p>
              <p className={styles.lede}>
                Learn to research an issue, represent a position and make a clear case — in a
                Model UN committee, a debate round and beyond.
              </p>
              <div className={styles.heroActions}>
                <Link href="/register" className={styles.primaryButton} data-magnetic>
                  Find your starting point
                  <Arrow className={styles.arrow} />
                </Link>
                <a href="#method" className={styles.ghostButton}>
                  See how it works
                </a>
              </div>
            </div>

            <aside className={styles.heroPanel} aria-label="The four movements of practice">
              <div className={styles.panelHead}>
                <span>Vidwan / Practice</span>
                <span>01—04</span>
              </div>
              <ul className={styles.panelList}>
                {["Research", "Speak", "Debate", "Resolve"].map((name, index) => (
                  <li className={styles.panelRow} key={name}>
                    <span>0{index + 1}</span>
                    <strong>{name}</strong>
                    <i>{["Frame", "Make", "Test", "Build"][index]}</i>
                  </li>
                ))}
              </ul>
              <div className={styles.panelFoot}>
                <span>A delegate’s route</span>
                <span>From page to room</span>
              </div>
            </aside>
          </div>
        </div>
      </section>

      <section className={styles.premise} id="about" aria-labelledby="premise-title">
        <div className={styles.wrap}>
          <div className={styles.premiseGrid} data-reveal>
            <div>
              <p className={styles.sectionLabel}>
                <b>01</b>
                <i aria-hidden="true" />
                Why Vidwan
              </p>
              <h2 className={styles.premiseTitle} id="premise-title">
                The work starts <span>before</span> you speak.
              </h2>
            </div>
            <div className={styles.premiseBody}>
              <p>
                Vidwan helps students practise the parts of Model UN and debate that happen before
                the speech.
              </p>
              <p>
                Read closely. Build a position you can explain. Take questions seriously. Then work
                with other people to find a way forward.
              </p>
              <a className={styles.textLink} href="#method">
                See how the journey works
                <Arrow className={styles.arrow} />
              </a>
            </div>
          </div>

          <div className={styles.principles}>
            {[
              ["A", "Ask a better question", "Look past the headline and find the facts that shape the issue."],
              ["B", "Make your case", "Give people a clear reason to understand — and challenge — your position."],
              ["C", "Move the discussion", "Bring different views into the work and help a group take its next step."],
            ].map(([mark, title, text], index) => (
              <article
                className={styles.principle}
                data-reveal
                key={mark}
                style={{ "--reveal-delay": `${index * 90}ms` } as CSSProperties}
              >
                <header>
                  <span>{mark}</span>
                </header>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <PracticeExperience />

      <section className={styles.method} id="method" aria-labelledby="method-title">
        <div className={styles.wrap}>
          <div className={styles.methodHead} data-reveal>
            <div>
              <p className={styles.sectionLabel}>
                <b>03</b>
                <i aria-hidden="true" />
                The Vidwan method
              </p>
              <h2 className={styles.sectionTitle} id="method-title">
                Five skills. <span>One step at a time.</span>
              </h2>
            </div>
            <p className={styles.methodNote}>
              Start with research, then move from an initial position to speaking, negotiation and
              leadership.
            </p>
          </div>

          <div className={styles.methodGrid} data-reveal>
            <div className={styles.stageRail} role="group" aria-label="Five stages of the Vidwan journey">
              {stages.map((item, index) => (
                <button
                  aria-pressed={index === activeStage}
                  className={styles.stageButton}
                  key={item.number}
                  onClick={() => setActiveStage(index)}
                  type="button"
                >
                  <span>{item.number}</span>
                  <strong>{item.title}</strong>
                  <i aria-hidden="true" />
                </button>
              ))}
            </div>

            <div className={styles.stageContent} key={stage.number}>
              <p className={styles.stageKicker}>
                Stage {stage.number}
                <i aria-hidden="true" />
                The delegate journey
              </p>
              <h3>
                {stage.title}
                <span>{stage.subtitle}</span>
              </h3>
              <p className={styles.stageDescription}>{stage.description}</p>
              <ul className={styles.stageActions}>
                {stage.actions.map((action, index) => (
                  <li key={action}>
                    <span>0{index + 1}</span>
                    {action}
                  </li>
                ))}
              </ul>
              <Link href="/register" className={styles.stageLink}>
                Begin here
                <Arrow className={styles.arrow} />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className={styles.programs} id="programs" aria-labelledby="programs-title">
        <div className={styles.wrap}>
          <div className={styles.programsHead} data-reveal>
            <div>
              <p className={styles.sectionLabel}>
                <b>04</b>
                <i aria-hidden="true" />
                Where you practise
              </p>
              <h2 className={styles.sectionTitle} id="programs-title">
                Choose your <span>starting point.</span>
              </h2>
            </div>
            <p className={styles.programsNote}>
              Model UN, debate and leadership ask different things of you. The preparation travels
              between them.
            </p>
          </div>

          <div className={styles.programList}>
            {programs.map((program, index) => (
              <Link
                className={styles.programRow}
                href="/register"
                key={program.number}
                data-reveal
                style={{ "--reveal-delay": `${index * 80}ms` } as CSSProperties}
                aria-label={`Explore ${program.title} with Vidwan`}
              >
                <span className={styles.programNumber}>{program.number}</span>
                <span className={styles.programName}>
                  {program.title}
                  <span>{program.tag}</span>
                </span>
                <span className={styles.programText}>{program.text}</span>
                <Arrow className={styles.programArrow} />
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className={styles.capabilities} id="skills" aria-labelledby="capabilities-title">
        <div className={styles.wrap}>
          <div className={styles.capabilitiesHead} data-reveal>
            <div>
              <p className={styles.sectionLabel}>
                <b>05</b>
                <i aria-hidden="true" />
                What you keep
              </p>
              <h2 className={styles.capabilityTitle} id="capabilities-title">
                What you learn <span>travels with you.</span>
              </h2>
            </div>
            <div className={styles.capabilityNote}>
              <p>
                Use these habits in class, at a conference, in a team or the next time you need to
                make a case.
              </p>
              <Link href="/register" className={styles.textLink}>
                Start building your toolkit
                <Arrow className={styles.arrow} />
              </Link>
            </div>
          </div>

          <div className={styles.capabilityGrid}>
            {capabilities.map((item, index) => (
              <article
                className={styles.capability}
                data-reveal
                key={item.number}
                style={{ "--reveal-delay": `${index * 70}ms` } as CSSProperties}
              >
                <span>{item.number}</span>
                <h3>{item.title}</h3>
                <p>{item.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className={styles.faq} id="faq" aria-labelledby="faq-title">
        <div className={styles.wrap}>
          <div className={styles.faqGrid}>
            <div className={styles.faqIntro} data-reveal>
              <p className={styles.sectionLabel}>
                <b>06</b>
                <i aria-hidden="true" />
                Good questions
              </p>
              <h2 className={styles.faqTitle} id="faq-title">
                Before you <span>step in.</span>
              </h2>
              <p>Start with the basics. Your next step can be simple.</p>
              <Link href="/register" className={styles.primaryButton} data-magnetic>
                Choose a starting point
                <Arrow className={styles.arrow} />
              </Link>
            </div>

            <div className={styles.faqList}>
              {questions.map(({ question, answer }, index) => (
                <details
                  className={styles.faqItem}
                  data-reveal
                  key={question}
                  style={{ "--reveal-delay": `${index * 70}ms` } as CSSProperties}
                >
                  <summary>
                    <span>
                      <i>0{index + 1}</i>
                      {question}
                    </span>
                    <b aria-hidden="true">+</b>
                  </summary>
                  <p>{answer}</p>
                </details>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className={styles.cta} aria-labelledby="cta-title">
        <div className={styles.wrap}>
          <div className={styles.ctaInner} data-reveal>
            <p className={styles.sectionLabel}>
              <b>07</b>
              <i aria-hidden="true" />
              Your next step
            </p>
            <h2 id="cta-title">
              Your next speech
              <span>starts here.</span>
            </h2>
            <p>
              Pick a starting point, build your first position and practise how to explain it.
            </p>
            <div className={styles.ctaActions}>
              <Link href="/register" className={styles.primaryButton} data-magnetic>
                Get started with Vidwan
                <Arrow className={styles.arrow} />
              </Link>
              <Link href="/student/login" className={styles.ghostButton}>
                Already a student? Sign in
              </Link>
            </div>
          </div>
        </div>
      </section>

      <footer className={styles.footer}>
        <div className={styles.wrap}>
          <div className={styles.footerTop} data-reveal>
            <div className={styles.footerBrand}>
              <Link href="/" aria-label="Vidwan home">
                <Wordmark />
              </Link>
              <p>
                Model UN, debate and leadership for students learning to research, represent and
                make their case.
              </p>
            </div>

            <nav className={styles.footerNav} aria-label="Footer navigation">
              <h2>Explore</h2>
              <a href="#practice">The practice</a>
              <a href="#method">The method</a>
              <a href="#programs">Programs</a>
              <a href="#faq">Questions</a>
            </nav>

            <nav className={styles.footerNav} aria-label="Access">
              <h2>Access</h2>
              <Link href="/register">Register</Link>
              <Link href="/student/login">Student sign in</Link>
              <Link href="/staff">Staff login</Link>
            </nav>
          </div>

          <div className={styles.footerBottom} data-reveal>
            <span>© {new Date().getFullYear()} Vidwan. All rights reserved.</span>
            <span>MUN · Debate · Youth leadership</span>
          </div>
        </div>
      </footer>

      <PointerEffects />
    </main>
  );
}
