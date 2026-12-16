"use client";

import Link from "next/link";
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";

import styles from "./page.module.css";

const navLinks = [
  { label: "Why Vidwan", href: "#about" },
  { label: "The practice", href: "#practice" },
  { label: "The method", href: "#method" },
  { label: "Programs", href: "#programs" },
  { label: "Questions", href: "#faq" },
];

const promises = [
  {
    letter: "A",
    title: "Start where you are.",
    text: "Beginner, intermediate and advanced tracks meet each student at their level. No prior conference experience is needed.",
    tone: styles.toneBlue,
  },
  {
    letter: "B",
    title: "Practise out loud.",
    text: "Every session asks students to speak, listen and respond. Skills grow through repetition, not slides alone.",
    tone: styles.toneCoral,
  },
  {
    letter: "C",
    title: "Leave with proof.",
    text: "Students build speeches, draft resolutions and receive clear feedback they can use in the next room.",
    tone: styles.toneGold,
  },
];

const chapters = [
  {
    number: "01",
    tab: "The question",
    kicker: "Start with the world",
    title: "Every position begins with a question.",
    description:
      "Look past the headline. Find the people, interests and history shaping the issue before deciding what you believe.",
    note: "The issue, in context",
    artifact: "Delegate brief / 01",
    artifactTitle: "Start with the issue.",
    artifactLines: ["People affected", "Evidence to test", "Position to shape"],
    tone: styles.toneBlue,
  },
  {
    number: "02",
    tab: "The evidence",
    kicker: "Follow the evidence",
    title: "Turn noise into a point of view.",
    description:
      "Compare sources, notice what is missing and build a position that can hold up when someone asks the next question.",
    note: "The position, with evidence",
    artifact: "Source notes / 02",
    artifactTitle: "Follow the evidence.",
    artifactLines: ["Compare sources", "Note what is absent", "Keep what holds up"],
    tone: styles.toneSky,
  },
  {
    number: "03",
    tab: "The floor",
    kicker: "Enter the room",
    title: "Preparation gives your voice direction.",
    description:
      "The first speech is only a beginning. Listen, make your case and stay open to the idea that shifts the room.",
    note: "The floor, your voice",
    artifact: "Speaking notes / 03",
    artifactTitle: "Make the point land.",
    artifactLines: ["One clear claim", "A detail that matters", "Room for response"],
    tone: styles.toneCoral,
  },
  {
    number: "04",
    tab: "The room",
    kicker: "Move ideas forward",
    title: "Good leadership leaves room for others.",
    description:
      "Bring different perspectives into the work and turn discussion into a way forward that more people can stand behind.",
    note: "The room, a way forward",
    artifact: "Working paper / 04",
    artifactTitle: "Build the next step.",
    artifactLines: ["Shared interests", "Language everyone owns", "A way forward"],
    tone: styles.toneGold,
  },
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

const programs = [
  {
    number: "01",
    title: "Model United Nations",
    text: "Research global issues, represent a position and work with other delegates toward resolution.",
    tag: "Understand · Represent · Resolve",
    tone: styles.programBlue,
  },
  {
    number: "02",
    title: "Debate",
    text: "Build arguments, examine opposing ideas and make a reasoned case with confidence.",
    tag: "Listen · Reason · Respond",
    tone: styles.programCoral,
  },
  {
    number: "03",
    title: "Leadership",
    text: "Practise the communication, collaboration and judgment that help groups move forward.",
    tag: "Connect · Decide · Lead",
    tone: styles.programGold,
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

const bandWords = ["Research", "Public speaking", "Debate", "Negotiation", "Leadership"];

function Reveal({
  children,
  delay = 0,
  className,
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      void Promise.resolve().then(() => setShown(true));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setShown(true);
            observer.disconnect();
          }
        });
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      data-shown={shown}
      className={`${styles.reveal} ${className ?? ""}`}
      style={{ "--delay": `${delay}ms` } as CSSProperties}
    >
      {children}
    </div>
  );
}

export default function HomePage() {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeChapter, setActiveChapter] = useState(0);
  const [activeStage, setActiveStage] = useState(0);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [menuOpen]);

  const chapter = chapters[activeChapter];
  const stage = stages[activeStage];

  return (
    <div className={styles.site} data-menu={menuOpen}>
      <a href="#main" className={styles.skipLink}>
        Skip to content
      </a>

      <header className={styles.header} data-scrolled={scrolled}>
        <div className={`${styles.container} ${styles.headerInner}`}>
          <Link href="/" className={styles.brand} aria-label="Vidwan home">
            <span className={styles.brandMark} aria-hidden="true">
              V
            </span>
            <span>Vidwan</span>
          </Link>

          <nav className={styles.desktopNav} aria-label="Main">
            {navLinks.map((link) => (
              <a key={link.href} href={link.href}>
                {link.label}
              </a>
            ))}
          </nav>

          <div className={styles.headerActions}>
            <Link href="/student/login" className={styles.textLink}>
              Student sign in
            </Link>
            <Link href="/register" className={styles.headerCta}>
              Get started
            </Link>
            <button
              type="button"
              className={styles.menuButton}
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              aria-expanded={menuOpen}
              aria-controls="mobile-menu"
              onClick={() => setMenuOpen((open) => !open)}
            >
              <span aria-hidden="true" />
              <span aria-hidden="true" />
            </button>
          </div>
        </div>

        {menuOpen && (
          <div id="mobile-menu" className={styles.mobileMenu}>
            <nav className={styles.mobileMenuLinks} aria-label="Mobile">
              {navLinks.map((link) => (
                <a key={link.href} href={link.href} onClick={() => setMenuOpen(false)}>
                  {link.label}
                  <span aria-hidden="true">→</span>
                </a>
              ))}
            </nav>
            <div className={styles.mobileMenuActions}>
              <Link href="/register" className={styles.btnPrimary} onClick={() => setMenuOpen(false)}>
                Get started
              </Link>
              <Link href="/student/login" className={styles.btnGhost} onClick={() => setMenuOpen(false)}>
                Student sign in
              </Link>
            </div>
          </div>
        )}
      </header>

      <main id="main">
        <section className={styles.hero}>
          <div className={styles.container}>
            <div className={styles.heroTop}>
              <Reveal className={styles.heroCopy}>
                <p className={styles.eyebrow}>Model United Nations · Debate · Leadership</p>
                <h1 className={styles.heroTitle}>
                  Take the floor.
                  <span className={styles.heroAccent}>Be ready for it.</span>
                </h1>
                <p className={styles.heroText}>
                  Vidwan helps students research, speak and lead with clarity. Start from where you
                  are. Grow one room at a time.
                </p>
                <div className={styles.heroActions}>
                  <Link href="/register" className={styles.btnPrimary}>
                    Start your journey <span aria-hidden="true">→</span>
                  </Link>
                  <a href="#practice" className={styles.btnGhost}>
                    See how it works
                  </a>
                </div>
                <ul className={styles.heroProof}>
                  <li>Beginner to advanced tracks</li>
                  <li>Live online classes</li>
                  <li>Feedback in every session</li>
                </ul>
              </Reveal>

              <Reveal className={styles.heroArt} delay={120}>
                <div aria-hidden="true" className={styles.artGrid}>
                  <div className={`${styles.artCard} ${styles.artBlue}`}>
                    <span className={styles.artLabel}>The delegate&apos;s route</span>
                    <ol className={styles.artSteps}>
                      <li>
                        <span>01</span> Research
                      </li>
                      <li>
                        <span>02</span> Speak
                      </li>
                      <li>
                        <span>03</span> Debate
                      </li>
                      <li>
                        <span>04</span> Lead
                      </li>
                    </ol>
                    <span className={styles.artBadge}>Think → Speak → Lead</span>
                  </div>
                  <div className={`${styles.artCard} ${styles.artCoral}`}>
                    <span className={styles.artBig}>5</span>
                    <span className={styles.artCaption}>skills you keep for life</span>
                  </div>
                  <div className={`${styles.artCard} ${styles.artGold}`}>
                    <span className={styles.artLabel}>From page to room</span>
                    <span className={styles.artArrow}>↗</span>
                  </div>
                </div>
              </Reveal>
            </div>
          </div>
        </section>

        <div className={styles.band} aria-label="Skills students practise">
          <div className={`${styles.container} ${styles.bandInner}`}>
            {bandWords.map((word, index) => (
              <span key={word} className={styles.bandWord}>
                {word}
                {index < bandWords.length - 1 && (
                  <span aria-hidden="true" className={styles.bandDot}>
                    ●
                  </span>
                )}
              </span>
            ))}
          </div>
        </div>

        <section id="about" className={styles.section}>
          <div className={styles.container}>
            <Reveal>
              <div className={styles.splitHead}>
                <p className={styles.kicker}>01 — Why Vidwan</p>
                <h2 className={styles.headline}>
                  Not just a conference.
                  <br />
                  Practice for the real room.
                </h2>
              </div>
            </Reveal>

            <div className={styles.introGrid}>
              <Reveal className={styles.introLead}>
                <p>
                  Most students learn to speak by speaking. Vidwan gives them a safe place to start,
                  a clear method to follow and honest feedback to improve.
                </p>
                <p>
                  The classroom is the practice ground. The confidence students build here travels
                  into debates, classrooms, interviews and every room where their voice matters.
                </p>
              </Reveal>

              <div className={styles.promiseCards}>
                {promises.map((promise, index) => (
                  <Reveal key={promise.letter} delay={index * 80}>
                    <article className={`${styles.promiseCard} ${promise.tone}`}>
                      <span className={styles.promiseLetter} aria-hidden="true">
                        {promise.letter}
                      </span>
                      <div>
                        <h3 className={styles.promiseTitle}>{promise.title}</h3>
                        <p>{promise.text}</p>
                      </div>
                    </article>
                  </Reveal>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section id="practice" className={`${styles.section} ${styles.sectionSoft}`}>
          <div className={styles.container}>
            <Reveal>
              <div className={styles.splitHead}>
                <p className={styles.kicker}>02 — Inside the journey</p>
                <h2 className={styles.headline}>
                  Four chapters.
                  <br />
                  One confident delegate.
                </h2>
              </div>
            </Reveal>

            <Reveal delay={80}>
              <div className={styles.chapterTabs} role="tablist" aria-label="A delegate's journey">
                {chapters.map((item, index) => (
                  <button
                    key={item.number}
                    type="button"
                    role="tab"
                    id={`chapter-tab-${index}`}
                    aria-selected={activeChapter === index}
                    aria-controls="chapter-panel"
                    className={styles.chapterTab}
                    onClick={() => setActiveChapter(index)}
                  >
                    <span>{item.number}</span>
                    {item.tab}
                  </button>
                ))}
              </div>

              <div
                id="chapter-panel"
                role="tabpanel"
                aria-labelledby={`chapter-tab-${activeChapter}`}
                className={styles.chapterPanel}
              >
                <div className={styles.chapterCopy}>
                  <p className={styles.kicker}>{chapter.kicker}</p>
                  <h3>{chapter.title}</h3>
                  <p className={styles.chapterText}>{chapter.description}</p>
                  <button
                    type="button"
                    className={styles.chapterNext}
                    onClick={() => setActiveChapter((activeChapter + 1) % chapters.length)}
                  >
                    Next chapter <span aria-hidden="true">→</span>
                  </button>
                </div>

                <div className={`${styles.chapterArt} ${chapter.tone}`} aria-hidden="true">
                  <span className={styles.artLabel}>{chapter.artifact}</span>
                  <p className={styles.chapterArtTitle}>{chapter.artifactTitle}</p>
                  <ul className={styles.chapterArtList}>
                    {chapter.artifactLines.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                  <span className={styles.artNote}>{chapter.note}</span>
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        <section id="method" className={styles.section}>
          <div className={styles.container}>
            <Reveal>
              <div className={styles.splitHead}>
                <p className={styles.kicker}>03 — The method</p>
                <h2 className={styles.headline}>
                  Five moves.
                  <br />
                  Every session.
                </h2>
              </div>
            </Reveal>

            <Reveal delay={80}>
              <div className={styles.methodGrid}>
                <div className={styles.methodList} role="tablist" aria-label="The Vidwan method">
                  {stages.map((item, index) => (
                    <button
                      key={item.number}
                      type="button"
                      role="tab"
                      id={`method-tab-${index}`}
                      aria-selected={activeStage === index}
                      aria-controls="method-panel"
                      className={styles.methodButton}
                      onClick={() => setActiveStage(index)}
                    >
                      <span className={styles.methodIndex}>{item.number}</span>
                      <span>
                        <span className={styles.methodName}>{item.title}</span>
                        <span className={styles.methodSub}>{item.subtitle}</span>
                      </span>
                    </button>
                  ))}
                </div>

                <div
                  id="method-panel"
                  role="tabpanel"
                  aria-labelledby={`method-tab-${activeStage}`}
                  className={styles.methodPanel}
                >
                  <span className={styles.methodNumber} aria-hidden="true">
                    {stage.number}
                  </span>
                  <h3>{stage.title}</h3>
                  <p className={styles.methodLead}>{stage.subtitle}</p>
                  <p className={styles.methodText}>{stage.description}</p>
                  <ul className={styles.methodActions}>
                    {stage.actions.map((action) => (
                      <li key={action}>
                        <span aria-hidden="true">✓</span>
                        {action}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        <section id="programs" className={`${styles.section} ${styles.sectionSoft}`}>
          <div className={styles.container}>
            <Reveal>
              <div className={styles.splitHead}>
                <p className={styles.kicker}>04 — Programs</p>
                <h2 className={styles.headline}>
                  Find your
                  <br />
                  starting point.
                </h2>
              </div>
            </Reveal>

            <div className={styles.programGrid}>
              {programs.map((program, index) => (
                <Reveal key={program.number} delay={index * 90}>
                  <article className={`${styles.programCard} ${program.tone}`}>
                    <span className={styles.programNumber}>{program.number}</span>
                    <h3 className={styles.programTitle}>{program.title}</h3>
                    <p className={styles.programText}>{program.text}</p>
                    <span className={styles.programTag}>{program.tag}</span>
                    <Link href="/register" className={styles.programLink}>
                      Join this track <span aria-hidden="true">→</span>
                    </Link>
                  </article>
                </Reveal>
              ))}
            </div>

            <Reveal delay={120}>
              <p className={styles.programsNote}>
                Already learning with Vidwan?{" "}
                <Link href="/student/login">Sign in to your student portal</Link> to see classes,
                materials, assignments and feedback.
              </p>
            </Reveal>
          </div>
        </section>

        <section id="skills" className={styles.section}>
          <div className={styles.container}>
            <Reveal>
              <div className={styles.splitHead}>
                <p className={styles.kicker}>05 — What students build</p>
                <h2 className={styles.headline}>
                  Six skills.
                  <br />
                  Useful far beyond MUN.
                </h2>
              </div>
            </Reveal>

            <div className={styles.skillsGrid}>
              {capabilities.map((skill, index) => (
                <Reveal key={skill.number} delay={(index % 3) * 70}>
                  <article className={styles.skillCard}>
                    <span className={styles.skillNumber}>{skill.number}</span>
                    <h3 className={styles.skillTitle}>{skill.title}</h3>
                    <p className={styles.skillText}>{skill.text}</p>
                  </article>
                </Reveal>
              ))}
            </div>

            <Reveal delay={100}>
              <div className={styles.portalBanner}>
                <div className={styles.portalCopy}>
                  <p className={styles.kickerLight}>The Vidwan portal</p>
                  <h3>Classes, materials and feedback in one calm place.</h3>
                  <p>
                    Students join live sessions, submit work and track progress. Teachers plan
                    classes and share resources. Everyone stays on the same page.
                  </p>
                </div>
                <div className={styles.portalActions}>
                  <Link href="/student/login" className={styles.btnLight}>
                    Student sign in <span aria-hidden="true">→</span>
                  </Link>
                  <Link href="/staff" className={styles.btnGhostLight}>
                    Staff access
                  </Link>
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        <section id="faq" className={`${styles.section} ${styles.sectionSoft}`}>
          <div className={styles.container}>
            <div className={styles.faqGrid}>
              <Reveal>
                <div className={styles.faqIntro}>
                  <p className={styles.kicker}>06 — Questions</p>
                  <h2 className={styles.headline}>Good to know before you begin.</h2>
                  <p className={styles.faqText}>
                    Still unsure about something? Register and tell us in the notes. We will help
                    you pick the right track.
                  </p>
                  <Link href="/register" className={styles.btnPrimary}>
                    Register your interest <span aria-hidden="true">→</span>
                  </Link>
                </div>
              </Reveal>

              <Reveal delay={100}>
                <div className={styles.faqList}>
                  {questions.map((item) => (
                    <details key={item.question} className={styles.faqItem}>
                      <summary className={styles.faqQuestion}>
                        {item.question}
                        <span aria-hidden="true" className={styles.faqPlus}>
                          +
                        </span>
                      </summary>
                      <p className={styles.faqAnswer}>{item.answer}</p>
                    </details>
                  ))}
                </div>
              </Reveal>
            </div>
          </div>
        </section>

        <section className={styles.ctaSection}>
          <div className={styles.container}>
            <Reveal>
              <div className={styles.ctaCard}>
                <div>
                  <p className={styles.ctaKicker}>Your next speech starts here</p>
                  <h2 className={styles.ctaTitle}>Ready to take the floor?</h2>
                  <p className={styles.ctaText}>
                    Tell us a little about yourself. We will help you find the right starting
                    point.
                  </p>
                </div>
                <div className={styles.ctaActions}>
                  <Link href="/register" className={styles.ctaPrimary}>
                    Start your journey <span aria-hidden="true">→</span>
                  </Link>
                  <a href="#about" className={styles.ctaGhost}>
                    Learn about Vidwan
                  </a>
                </div>
              </div>
            </Reveal>
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.container}>
          <div className={styles.footerTop}>
            <div className={styles.footerBrand}>
              <Link href="/" className={styles.brand} aria-label="Vidwan home">
                <span className={styles.brandMark} aria-hidden="true">
                  V
                </span>
                <span>Vidwan</span>
              </Link>
              <p className={styles.footerText}>
                Think · Speak · Lead. Practice for the rooms that matter.
              </p>
            </div>

            <div className={styles.footerCols}>
              <div className={styles.footerCol}>
                <p className={styles.footerColTitle}>Explore</p>
                {navLinks.map((link) => (
                  <a key={link.href} href={link.href} className={styles.footerLink}>
                    {link.label}
                  </a>
                ))}
              </div>
              <div className={styles.footerCol}>
                <p className={styles.footerColTitle}>Get started</p>
                <Link href="/register" className={styles.footerLink}>
                  Register
                </Link>
                <Link href="/student/login" className={styles.footerLink}>
                  Student sign in
                </Link>
                <Link href="/staff" className={styles.footerLink}>
                  Staff access
                </Link>
              </div>
            </div>
          </div>

          <div className={styles.footerBottom}>
            <span>© {new Date().getFullYear()} Vidwan</span>
            <span>Model United Nations · Debate · Leadership</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
