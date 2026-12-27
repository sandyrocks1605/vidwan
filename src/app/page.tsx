"use client";

import Image from "next/image";
import Link from "next/link";
import {
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  memo,
  useEffect,
  useRef,
  useState,
} from "react";

import PointerEffects from "@/components/PointerEffects";

import styles from "./page.module.css";

const stageItems = [
  {
    number: "01",
    persona: "The Researcher",
    title: "Research",
    subtitle: "Know what matters.",
    description:
      "Start with the issue, the evidence and the people affected. Learn to separate strong sources from noise and build a position you can stand behind.",
    image: "/images/journey/01.webp",
    alt: "A student delegate holds a research folder and a marked brief",
  },
  {
    number: "02",
    persona: "The Speaker",
    title: "Speak",
    subtitle: "Make the point land.",
    description:
      "Turn preparation into presence. Shape a clear opening, choose the right detail and communicate your thinking so others can follow it.",
    image: "/images/journey/02.webp",
    alt: "A student delegate speaks into a microphone at a podium",
  },
  {
    number: "03",
    persona: "The Debater",
    title: "Debate",
    subtitle: "Challenge ideas, with purpose.",
    description:
      "Listen closely, spot the logic and respond to the argument in front of you. Strong debate makes room for better thinking.",
    image: "/images/journey/03.webp",
    alt: "Two student delegates debate an idea across a table",
  },
  {
    number: "04",
    persona: "The Diplomat",
    title: "Negotiate",
    subtitle: "Move toward common ground.",
    description:
      "Understand what different people need, build trust and turn competing positions into practical ways forward.",
    image: "/images/journey/04.webp",
    alt: "Four student delegates lean over a shared document",
  },
  {
    number: "05",
    persona: "The Chair",
    title: "Lead",
    subtitle: "Help the room move forward.",
    description:
      "Bring research, communication and judgment together. Leadership is the work of giving a group direction and helping people act.",
    image: "/images/journey/05.webp",
    alt: "A student chair sits at the head of a committee table",
  },
];

const menuLinks = [
  { label: "The practice", href: "#practice" },
  { label: "The method", href: "#method" },
  { label: "Programs", href: "#programs" },
  { label: "Student sign in", href: "/student/login" },
  { label: "Staff access", href: "/staff" },
];

const marqueeItems = [
  "Model United Nations",
  "Debate",
  "Leadership",
  "Research",
  "Public speaking",
  "Negotiation",
  "Resolution",
];

const statementText =
  "Vidwan exists to turn quiet curiosity into a clear voice — and to give the next generation of leaders a room to practise. We believe the leaders of tomorrow are already finding their voice today.";

const statementWords = statementText.split(" ");

const footerGroups = [
  {
    title: "Explore",
    links: [
      { label: "The practice", href: "#practice" },
      { label: "The method", href: "#method" },
      { label: "Programs", href: "#programs" },
    ],
  },
  {
    title: "Access",
    links: [
      { label: "Register", href: "/register" },
      { label: "Student sign in", href: "/student/login" },
      { label: "Staff access", href: "/staff" },
    ],
  },
  {
    title: "Programs",
    links: [
      { label: "Model United Nations", href: "/register" },
      { label: "Debate", href: "/register" },
      { label: "Leadership", href: "/register" },
    ],
  },
];

/* Pixel field: a large V inside an orbit, built from small tiles. */
const PIXEL_COLUMNS = 48;
const PIXEL_ROWS = 26;
const PIXEL_CELLS = (() => {
  const cells: { x: number; y: number; fill: string }[] = [];
  let seed = 20260214;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  const distanceToLine = (
    px: number,
    py: number,
    ax: number,
    ay: number,
    bx: number,
    by: number
  ) => {
    const dx = bx - ax;
    const dy = by - ay;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  };

  for (let row = 0; row < PIXEL_ROWS; row += 1) {
    for (let column = 0; column < PIXEL_COLUMNS; column += 1) {
      const x = ((column + 0.5) / PIXEL_COLUMNS) * 2 - 1;
      const y = ((row + 0.5) / PIXEL_ROWS) * 2 - 1;
      const leftArm = distanceToLine(x, y, -0.43, -0.72, -0.04, 0.76);
      const rightArm = distanceToLine(x, y, 0.43, -0.72, 0.04, 0.76);
      const arm = Math.min(leftArm, rightArm);
      const inV = arm < 0.13;
      const radius = Math.hypot(x / 0.94, y / 0.82);
      const onOrbit =
        (Math.abs(radius - 0.9) < 0.03 || Math.abs(radius - 0.8) < 0.012) &&
        (column * 3 + row * 5) % 7 !== 0;
      const inHalo = radius < 0.9 && random() < 0.085;

      if (!inV && !onOrbit && !inHalo) continue;

      let fill = "#122b49";
      if (onOrbit) fill = "#254873";
      if (inV) {
        const roll = random();
        if (roll < 0.08) fill = "#8bb4ff";
        else if (roll < 0.2) fill = "#6593ff";
        else if (leftArm < rightArm) fill = "#3e6ab3";
        else fill = "#4b79c4";
      }

      cells.push({ x: column + 0.1, y: row + 0.1, fill });
    }
  }
  return cells;
})();

const PixelField = memo(function PixelField() {
  return (
    <div className={styles.pixelWrap} aria-hidden="true">
      <svg
        className={styles.pixelSvg}
        viewBox={`0 0 ${PIXEL_COLUMNS} ${PIXEL_ROWS}`}
        role="presentation"
      >
        {PIXEL_CELLS.map((cell) => (
          <rect
            key={`${cell.x}-${cell.y}`}
            x={cell.x}
            y={cell.y}
            width="0.8"
            height="0.8"
            rx="0.12"
            fill={cell.fill}
          />
        ))}
      </svg>
    </div>
  );
});

function cssVars(values: Record<string, string | number>) {
  return values as CSSProperties;
}

function wrapIndex(index: number, total: number) {
  return ((index % total) + total) % total;
}

function Arrow({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3.5 10h12M10.5 5l5 5-5 5" />
    </svg>
  );
}

function Chevron({ direction }: { direction: "left" | "right" }) {
  return (
    <svg
      aria-hidden="true"
      className={styles.chevron}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={direction === "left" ? "M12 4.5 6.5 10l5.5 5.5" : "M8 4.5 13.5 10 8 15.5"} />
    </svg>
  );
}

function WordReveal({ text, start = 0 }: { text: string; start?: number }) {
  return (
    <>
      {text.split(" ").map((word, index) => (
        <span className={styles.word} key={`${word}-${index}`}>
          <span style={cssVars({ "--i": start + index })}>{word}</span>
        </span>
      ))}
    </>
  );
}

function JourneyCarousel() {
  const [active, setActive] = useState(0);
  const [drag, setDrag] = useState(0);
  const [dragging, setDragging] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef({
    active: false,
    startX: 0,
    startDrag: 0,
    moved: false,
    pointerId: -1,
  });

  const total = stageItems.length;
  const current = stageItems[active];

  const goTo = (index: number) => {
    setActive(wrapIndex(index, total));
    setDrag(0);
  };

  const setTilt = (clientX: number, clientY: number) => {
    const section = sectionRef.current;
    if (!section) return;
    const bounds = section.getBoundingClientRect();
    const tiltX = Math.max(-1, Math.min(1, ((clientX - bounds.left) / bounds.width - 0.5) * 2));
    const tiltY = Math.max(-1, Math.min(1, ((clientY - bounds.top) / bounds.height - 0.5) * 2));
    section.style.setProperty("--tilt-x", tiltX.toFixed(3));
    section.style.setProperty("--tilt-y", tiltY.toFixed(3));
  };

  const resetTilt = () => {
    const section = sectionRef.current;
    if (!section) return;
    section.style.setProperty("--tilt-x", "0");
    section.style.setProperty("--tilt-y", "0");
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    dragRef.current = {
      active: true,
      startX: event.clientX,
      startDrag: drag,
      moved: false,
      pointerId: event.pointerId,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const info = dragRef.current;
    if (info.active && info.pointerId === event.pointerId) {
      const deltaX = event.clientX - info.startX;
      if (Math.abs(deltaX) > 7) info.moved = true;
      const step = Math.min(300, Math.max(140, window.innerWidth * 0.22));
      setDrag(info.startDrag - deltaX / step);
    }
    setTilt(event.clientX, event.clientY);
  };

  const finishDrag = (event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const info = dragRef.current;
    if (!info.active || info.pointerId !== event.pointerId) return;
    info.active = false;
    setDragging(false);
    if (stageRef.current?.hasPointerCapture(event.pointerId)) {
      stageRef.current.releasePointerCapture(event.pointerId);
    }

    if (!cancelled && info.moved) {
      setActive((value) => wrapIndex(value + Math.round(drag), total));
    } else if (!cancelled) {
      const target = document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest<HTMLElement>("[data-card-index]");
      if (target) {
        const index = Number(target.dataset.cardIndex);
        if (Number.isFinite(index)) setActive(wrapIndex(index, total));
      }
    }
    setDrag(0);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      goTo(active - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      goTo(active + 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      goTo(0);
    } else if (event.key === "End") {
      event.preventDefault();
      goTo(total - 1);
    }
  };

  return (
    <section
      className={styles.carousel}
      data-dragging={dragging}
      id="practice"
      onPointerLeave={() => {
        if (!dragRef.current.active) resetTilt();
      }}
      onPointerMove={(event) => setTilt(event.clientX, event.clientY)}
      ref={sectionRef}
      aria-labelledby="practice-title"
    >
      <h2 className={styles.srOnly} id="practice-title">
        The five stages of the Vidwan journey
      </h2>

      <div className={styles.container}>
        <div className={styles.carouselTop}>
          <p className={styles.kicker}>
            <span>02</span>
            <i aria-hidden="true" />
            The practice
          </p>
          <p className={styles.hint}>
            <span className={styles.hintDesktop}>Click and drag to explore all five stages</span>
            <span className={styles.hintMobile}>Swipe to explore all five stages</span>
          </p>
        </div>
      </div>

      <div className={styles.carouselStageWrap}>
        <PixelField />

        <button
          aria-label="Previous stage"
          className={`${styles.navButton} ${styles.navPrev}`}
          onClick={() => goTo(active - 1)}
          type="button"
        >
          <Chevron direction="left" />
        </button>

        <div
          aria-label="Five stages of the Vidwan journey. Use the left and right arrow keys to move."
          aria-roledescription="carousel"
          className={styles.stage}
          data-cursor="drag"
          onKeyDown={handleKeyDown}
          onPointerCancel={(event) => finishDrag(event, true)}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(event) => finishDrag(event, false)}
          ref={stageRef}
          role="group"
          tabIndex={0}
        >
          {stageItems.map((item, index) => {
            let offset = index - active - drag;
            while (offset > total / 2) offset -= total;
            while (offset < -total / 2) offset += total;
            const distance = Math.abs(offset);

            return (
              <article
                aria-hidden="true"
                className={styles.card}
                data-active={index === active ? "true" : "false"}
                data-card-index={index}
                data-dragging={dragging}
                key={item.number}
                style={cssVars({
                  "--offset": offset.toFixed(4),
                  "--distance": distance.toFixed(4),
                  "--card-index": index,
                  zIndex: Math.round(20 - distance * 4),
                })}
              >
                <div className={styles.cardShell}>
                  <div className={styles.cardImageWrap}>
                    <Image
                      alt=""
                      draggable={false}
                      fill
                      sizes="(max-width: 760px) 170px, (max-width: 1200px) 23vw, 268px"
                      src={item.image}
                    />
                    <span className={styles.cardNumber}>{item.number}</span>
                  </div>
                  <div className={styles.cardPlate}>
                    <div className={styles.cardPlateText}>
                      <strong>{item.persona}</strong>
                      <span>{item.title}</span>
                    </div>
                    <span className={styles.cardArrow} aria-hidden="true">
                      ↗
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        <button
          aria-label="Next stage"
          className={`${styles.navButton} ${styles.navNext}`}
          onClick={() => goTo(active + 1)}
          type="button"
        >
          <Chevron direction="right" />
        </button>

        <p className={styles.srOnly} aria-live="polite">
          {`Stage ${current.number} of ${String(total).padStart(2, "0")}: ${current.title}. ${current.subtitle}`}
        </p>
      </div>

      <div className={styles.container}>
        <div className={styles.carouselBottom}>
          <p className={styles.carouselNow} aria-hidden="true">
            <span className={styles.nowIndex}>{current.number}</span>
            <span className={styles.nowText}>{current.title}</span>
            <i aria-hidden="true" />
            <span>{current.subtitle}</span>
          </p>

          <div className={styles.pager} role="group" aria-label="Choose a stage">
            {stageItems.map((item, index) => (
              <button
                aria-label={`Show stage ${item.number}: ${item.title}`}
                aria-pressed={index === active}
                className={styles.pagerButton}
                key={item.number}
                onClick={() => goTo(index)}
                type="button"
              >
                <span />
              </button>
            ))}
          </div>

          <span className={styles.carouselCount} aria-hidden="true">
            {current.number} <i>/</i> {String(total).padStart(2, "0")}
          </span>
        </div>
      </div>
    </section>
  );
}

function PhonePreview({ clone = false }: { clone?: boolean }) {
  return (
    <div
      aria-hidden={clone ? "true" : undefined}
      aria-label={clone ? undefined : "Preview of the Vidwan student session screen"}
      className={styles.phone}
      data-clone={clone}
      role={clone ? undefined : "img"}
    >
      <div className={styles.phoneScreen}>
        <div className={styles.phoneStatus}>
          <span>9:41</span>
          <span className={styles.phoneNotch} aria-hidden="true" />
          <span className={styles.phoneSignal} aria-hidden="true">
            <b />
            <b />
            <b />
          </span>
        </div>

        <div className={styles.phoneHeader}>
          <span className={styles.phoneBrand}>VIDWAN</span>
          <span className={styles.phoneAvatar}>V</span>
        </div>

        <div className={styles.phoneHero}>
          <div className={styles.phoneHeroTop}>
            <span className={styles.phoneHeroLabel}>Today’s brief</span>
            <span className={styles.phoneHeroMeta}>Session 04</span>
          </div>
          <p className={styles.phoneHeroTitle}>Water &amp; peace.</p>
          <p className={styles.phoneHeroSub}>UN Security Council</p>
          <div className={styles.phoneScore}>
            <strong>92</strong>
            <span>prep</span>
          </div>
        </div>

        <div className={styles.phonePanel}>
          <div className={styles.phonePanelHead}>
            <span>Your route</span>
            <span>3 of 5</span>
          </div>
          <div className={styles.phoneRow}>
            <span className={styles.phoneRowNum}>01</span>
            <span className={styles.phoneRowText}>
              <strong>Research</strong>
              <small>Position ready</small>
            </span>
            <span className={styles.phoneRowState} data-done="true">
              ✓
            </span>
          </div>
          <div className={styles.phoneRow}>
            <span className={styles.phoneRowNum}>02</span>
            <span className={styles.phoneRowText}>
              <strong>Open the speech</strong>
              <small>Forty seconds</small>
            </span>
            <span className={styles.phoneRowState}>→</span>
          </div>
          <div className={styles.phoneRow}>
            <span className={styles.phoneRowNum}>03</span>
            <span className={styles.phoneRowText}>
              <strong>Take the questions</strong>
              <small>Stay with the point</small>
            </span>
            <span className={styles.phoneRowState}>·</span>
          </div>
        </div>

        <p className={styles.phoneNote}>“The floor is yours.”</p>
        <div className={styles.phoneButton}>
          Enter the room <span aria-hidden="true">→</span>
        </div>
      </div>
    </div>
  );
}

export default function HomePage() {
  const siteRef = useRef<HTMLElement>(null);
  const heroRef = useRef<HTMLElement>(null);
  const statementRef = useRef<HTMLElement>(null);
  const prefooterRef = useRef<HTMLElement>(null);
  const lastScrollRef = useRef(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [marqueePaused, setMarqueePaused] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [headerHidden, setHeaderHidden] = useState(false);

  useEffect(() => {
    const html = document.documentElement;
    const previousBody = document.body.style.backgroundColor;
    const previousHtml = html.style.backgroundColor;
    document.body.style.backgroundColor = "#071426";
    html.style.backgroundColor = "#071426";

    return () => {
      document.body.style.backgroundColor = previousBody;
      html.style.backgroundColor = previousHtml;
    };
  }, []);

  useEffect(() => {
    document.body.style.overflow = menuOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  useEffect(() => {
    const hero = heroRef.current;
    const statement = statementRef.current;
    const prefooter = prefooterRef.current;
    const site = siteRef.current;
    if (!hero || !statement || !prefooter || !site) return;

    const rows = Array.from(site.querySelectorAll<HTMLElement>("[data-stage-row]"));
    const clamp = (value: number) => Math.min(1, Math.max(0, value));

    const showAll = () => {
      hero.style.setProperty("--hp", "0");
      statement.style.setProperty("--sp", "1");
      prefooter.style.setProperty("--pp", "0");
      rows.forEach((row) => row.style.setProperty("--rp", "1"));
    };

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      showAll();
      const onReducedScroll = () => setScrolled(window.scrollY > 28);
      window.addEventListener("scroll", onReducedScroll, { passive: true });
      return () => window.removeEventListener("scroll", onReducedScroll);
    }

    let frame = 0;

    const update = () => {
      frame = 0;
      const viewport = window.innerHeight;

      const nextScrolled = window.scrollY > 28;
      setScrolled((value) => (value === nextScrolled ? value : nextScrolled));

      const scrollY = window.scrollY;
      const previousY = lastScrollRef.current;
      if (Math.abs(scrollY - previousY) > 8) {
        if (scrollY > 160 && scrollY > previousY) setHeaderHidden(true);
        else if (scrollY < previousY || scrollY <= 80) setHeaderHidden(false);
        lastScrollRef.current = scrollY;
      }

      const heroBounds = hero.getBoundingClientRect();
      const heroProgress = clamp(-heroBounds.top / Math.max(1, heroBounds.height * 0.9));
      hero.style.setProperty("--hp", heroProgress.toFixed(4));

      const statementBounds = statement.getBoundingClientRect();
      const statementProgress = clamp(
        (viewport * 0.86 - statementBounds.top) / (statementBounds.height + viewport * 0.31)
      );
      statement.style.setProperty("--sp", statementProgress.toFixed(4));

      rows.forEach((row) => {
        const bounds = row.getBoundingClientRect();
        const progress = clamp((viewport * 0.9 - bounds.top) / (viewport * 0.5));
        const eased = progress * progress * (3 - 2 * progress);
        row.style.setProperty("--rp", eased.toFixed(4));
      });

      const prefooterBounds = prefooter.getBoundingClientRect();
      const prefooterDistance = Math.max(1, prefooter.offsetHeight - viewport);
      const prefooterProgress = clamp(-prefooterBounds.top / prefooterDistance);
      prefooter.style.setProperty("--pp", prefooterProgress.toFixed(4));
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

  const handleHeroMove = (event: ReactMouseEvent<HTMLElement>) => {
    const hero = heroRef.current;
    if (!hero) return;
    const bounds = hero.getBoundingClientRect();
    const x = Math.max(-1, Math.min(1, ((event.clientX - bounds.left) / bounds.width - 0.5) * 2));
    const y = Math.max(-1, Math.min(1, ((event.clientY - bounds.top) / bounds.height - 0.5) * 2));
    hero.style.setProperty("--mx", x.toFixed(3));
    hero.style.setProperty("--my", y.toFixed(3));
  };

  const handleHeroLeave = () => {
    const hero = heroRef.current;
    if (!hero) return;
    hero.style.setProperty("--mx", "0");
    hero.style.setProperty("--my", "0");
  };

  const toggleMenu = () => {
    setHeaderHidden(false);
    setMenuOpen((open) => !open);
  };

  const handleMenuLink = (event: ReactMouseEvent<HTMLAnchorElement>, href: string) => {
    if (!href.startsWith("#")) {
      setMenuOpen(false);
      return;
    }
    event.preventDefault();
    setHeaderHidden(false);
    setMenuOpen(false);
    window.setTimeout(() => {
      const target = document.querySelector(href);
      if (!target) return;
      const top = target.getBoundingClientRect().top + window.scrollY - 24;
      window.scrollTo({ top, behavior: "smooth" });
    }, 260);
  };

  return (
    <main className={styles.site} ref={siteRef}>
      <div className={styles.intro} aria-hidden="true">
        <div className={styles.introInner}>
          <span className={styles.introMark}>
            <Image alt="" height={234} src="/images/brand/v-mark.png" width={256} />
          </span>
          <span className={styles.introWord}>VIDWAN</span>
          <span className={styles.introLine} />
          <span className={styles.introTag}>Think · Speak · Lead</span>
        </div>
      </div>

      <div className={styles.grain} aria-hidden="true" />

      <header
        className={styles.header}
        data-hidden={headerHidden && !menuOpen}
        data-menu-open={menuOpen}
        data-scrolled={scrolled}
      >
        <div className={styles.headerInner}>
          <Link aria-label="Vidwan home" className={styles.brand} href="/">
            <span className={styles.brandMark}>
              <Image alt="" height={234} priority src="/images/brand/v-mark.png" width={256} />
            </span>
            <span className={styles.brandWord}>VIDWAN</span>
          </Link>

          <button
            aria-controls="site-menu"
            aria-expanded={menuOpen}
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            className={styles.menuButton}
            onClick={toggleMenu}
            type="button"
          >
            <span className={styles.menuIcon} data-open={menuOpen} aria-hidden="true">
              <span />
              <span />
            </span>
            <span className={styles.menuButtonLabel}>{menuOpen ? "Close" : "Menu"}</span>
          </button>

          <Link className={styles.headerCta} data-magnetic href="/register">
            Begin
            <span className={styles.btnCircle}>
              <Arrow className={styles.arrow} />
            </span>
          </Link>
        </div>
      </header>

      {menuOpen && (
        <div className={styles.menuOverlay} id="site-menu">
          <div className={styles.menuInner}>
            <nav aria-label="Site menu" className={styles.menuNav}>
              {menuLinks.map((link, index) =>
                link.href.startsWith("#") ? (
                  <a
                    className={styles.menuLink}
                    href={link.href}
                    key={link.label}
                    onClick={(event) => handleMenuLink(event, link.href)}
                    style={cssVars({ "--mi": index })}
                  >
                    <span className={styles.menuIndex}>0{index + 1}</span>
                    <span className={styles.menuLinkText}>{link.label}</span>
                    <span className={styles.menuArrow} aria-hidden="true">
                      ↗
                    </span>
                  </a>
                ) : (
                  <Link
                    className={styles.menuLink}
                    href={link.href}
                    key={link.label}
                    onClick={() => setMenuOpen(false)}
                    style={cssVars({ "--mi": index })}
                  >
                    <span className={styles.menuIndex}>0{index + 1}</span>
                    <span className={styles.menuLinkText}>{link.label}</span>
                    <span className={styles.menuArrow} aria-hidden="true">
                      ↗
                    </span>
                  </Link>
                )
              )}
            </nav>

            <aside className={styles.menuAside}>
              <p className={styles.menuAsideLabel}>One question. One room. One clear voice.</p>
              <p className={styles.menuAsideText}>
                Start with a single stage. Learn to research it, speak to it and bring other people
                into the work.
              </p>
              <Link
                className={styles.bigButton}
                data-magnetic
                href="/register"
                onClick={() => setMenuOpen(false)}
              >
                Start your journey
                <span className={styles.btnCircle}>
                  <Arrow className={styles.arrow} />
                </span>
              </Link>
              <div className={styles.menuAsideMeta}>
                <span>Think</span>
                <i aria-hidden="true" />
                <span>Speak</span>
                <i aria-hidden="true" />
                <span>Lead</span>
              </div>
            </aside>
          </div>
        </div>
      )}

      <section
        aria-labelledby="hero-title"
        className={styles.hero}
        onMouseLeave={handleHeroLeave}
        onMouseMove={handleHeroMove}
        ref={heroRef}
      >
        <div className={styles.heroGlow} aria-hidden="true" />

        <div className={styles.container}>
          <div className={styles.heroTop}>
            <p className={styles.pill}>The Vidwan experience</p>
            <p className={styles.heroSmallNote}>
              <span>Model UN</span>
              <i aria-hidden="true" />
              <span>Debate</span>
              <i aria-hidden="true" />
              <span>Leadership</span>
            </p>
          </div>

          <div className={styles.heroGrid}>
            <h1 className={styles.heroTitle} id="hero-title">
              <span className={styles.heroLine}>
                <WordReveal start={0} text="Leadership begins" />
              </span>
              <span className={styles.heroLine}>
                <WordReveal start={2} text="long before you" />
              </span>
              <span className={styles.heroLine}>
                <WordReveal start={5} text="take the floor." />
              </span>
            </h1>

            <div className={styles.heroSide}>
              <p className={styles.heroDesc}>
                Model United Nations, debate and leadership for students learning to research
                deeply, speak clearly and move a room.
              </p>
              <a className={styles.scrollCue} href="#practice">
                <span className={styles.scrollCueCircle} aria-hidden="true">
                  <Arrow className={styles.scrollArrow} />
                </span>
                <span>Scroll to explore</span>
              </a>
            </div>
          </div>
        </div>
      </section>

      <JourneyCarousel />

      <section className={styles.statement} ref={statementRef}>
        <div className={styles.container}>
          <h2 className={styles.statementTitle}>
            {statementWords.map((word, index) => (
              <span
                className={styles.statementWord}
                key={`${word}-${index}`}
                style={cssVars({ "--wi": index })}
              >
                {word}{" "}
              </span>
            ))}
          </h2>
        </div>
      </section>

      <section aria-label="Vidwan programs" className={styles.marquee} data-paused={marqueePaused} id="programs">
        <div className={styles.marqueeTrack}>
          {[0, 1].map((copy) => (
            <div aria-hidden={copy === 1 ? "true" : undefined} className={styles.marqueeGroup} key={copy}>
              {marqueeItems.map((item, index) => (
                <span className={styles.marqueeItem} data-muted={index % 2 === 1} key={`${copy}-${item}`}>
                  <i aria-hidden="true" />
                  {item}
                </span>
              ))}
            </div>
          ))}
        </div>
        <button
          aria-label={marqueePaused ? "Play the program ticker" : "Pause the program ticker"}
          aria-pressed={marqueePaused}
          className={styles.marqueeToggle}
          onClick={() => setMarqueePaused((paused) => !paused)}
          type="button"
        >
          {marqueePaused ? (
            <svg aria-hidden="true" fill="currentColor" viewBox="0 0 12 12">
              <path d="M3 2.2v7.6L10 6 3 2.2Z" />
            </svg>
          ) : (
            <svg aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4" viewBox="0 0 12 12">
              <path d="M4 2.5v7M8 2.5v7" />
            </svg>
          )}
        </button>
      </section>

      <section aria-labelledby="method-title" className={styles.stages} id="method">
        <div className={styles.container}>
          <div className={styles.stageLayout}>
            <div className={styles.stageHead}>
              <p className={styles.kicker}>
                <span>03</span>
                <i aria-hidden="true" />
                The method
              </p>
              <h2 className={styles.stageTitle} id="method-title">
                Five stages.{" "}
                <span>One voice.</span>
              </h2>
              <p className={styles.stageIntro}>
                Start with one question. Then move through the work that turns preparation into
                presence, and presence into progress.
              </p>
              <p className={styles.stageMeta}>Model UN · Debate · Leadership</p>
            </div>

            <div className={styles.stageList}>
              {stageItems.map((item, index) => (
                <article
                  className={styles.stageRow}
                  data-stage-row
                  key={item.number}
                  style={cssVars({ "--direction": index % 2 === 0 ? 1 : -1 })}
                >
                  <div className={styles.portrait}>
                    <div className={styles.portraitFrame}>
                      <Image
                        alt={item.alt}
                        fill
                        sizes="(max-width: 960px) 36vw, 230px"
                        src={item.image}
                      />
                    </div>
                  </div>

                  <div className={styles.rowLine} aria-hidden="true">
                    <span />
                    <span />
                  </div>

                  <div className={styles.stageBody}>
                    <p className={styles.stageTag}>
                      <span>{item.number}</span>
                      <i aria-hidden="true" />
                      {item.title}
                    </p>
                    <h3 className={styles.stageBodyTitle}>{item.subtitle}</h3>
                    <p className={styles.stageDescription}>{item.description}</p>
                    <Link
                      aria-label={`Begin with the ${item.title} stage`}
                      className={styles.stageAction}
                      href="/register"
                    >
                      Begin here
                      <span className={styles.stageActionCircle}>
                        <Arrow className={styles.arrow} />
                      </span>
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className={styles.prefooter} id="begin" ref={prefooterRef} aria-labelledby="begin-title">
        <div className={styles.prefooterSticky}>
          <div className={styles.prefooterLeft}>
            <div className={styles.prefooterCopy}>
              <p className={styles.pill}>It’s your turn</p>
              <h2 className={styles.prefooterTitle} id="begin-title">
                Take the floor.
                <br />
                Make your case.
                <br />
                Write the next chapter.
              </h2>
              <p className={styles.prefooterText}>
                One starting point is enough. Choose a stage, bring your curiosity and begin.
              </p>
              <Link className={styles.bigButton} data-magnetic href="/register">
                Start your journey
                <span className={styles.btnCircle}>
                  <Arrow className={styles.arrow} />
                </span>
              </Link>
            </div>
          </div>

          <div className={styles.prefooterRight}>
            <div className={styles.dotGrid} aria-hidden="true" />
            <div className={styles.phoneGlow} aria-hidden="true" />
            <div className={styles.phoneTrack}>
              <PhonePreview clone />
              <PhonePreview />
              <PhonePreview clone />
            </div>
          </div>
        </div>
      </section>

      <footer className={styles.footer}>
        <div className={styles.container}>
          <div className={styles.footerTop}>
            <div className={styles.footerBrand}>
              <Link aria-label="Vidwan home" className={styles.footerBrandLink} href="/">
                <span className={styles.footerBrandMark}>
                  <Image alt="" height={234} src="/images/brand/v-mark.png" width={256} />
                </span>
                <span className={styles.footerBrandText}>VIDWAN</span>
              </Link>
              <p>
                Model UN, debate and leadership for students learning to research, represent and
                make their case.
              </p>
            </div>

            {footerGroups.map((group) => (
              <nav aria-label={group.title} className={styles.footerNav} key={group.title}>
                <h2 className={styles.footerNavTitle}>{group.title}</h2>
                {group.links.map((link) =>
                  link.href.startsWith("#") ? (
                    <a className={styles.footerNavLink} href={link.href} key={link.label}>
                      {link.label}
                    </a>
                  ) : (
                    <Link className={styles.footerNavLink} href={link.href} key={link.label}>
                      {link.label}
                    </Link>
                  )
                )}
              </nav>
            ))}
          </div>

          <div className={styles.footerNoteRow}>
            <p className={styles.footerNote}>
              Vidwan is a learning programme for young people. Students practise research,
              structured thinking, public speaking, debate, negotiation and leadership through
              Model United Nations, debate and leadership tracks.
            </p>
            <p className={styles.footerMark}>
              <strong>VIDWAN</strong>
              <span>Think · Speak · Lead</span>
            </p>
          </div>

          <div className={styles.footerBottom}>
            <span>© {new Date().getFullYear()} Vidwan. All rights reserved.</span>
            <span>Made for the next voice in the room.</span>
          </div>
        </div>
      </footer>

      <PointerEffects tone="dark" />
    </main>
  );
}
