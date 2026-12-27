import SandHero from "@/components/SandHero";
import styles from "./page.module.css";

const features = [
  {
    title: "Made of light",
    body: "Every picture is rebuilt from over a hundred thousand grains, drawn on the GPU every frame.",
  },
  {
    title: "Always moving",
    body: "One side of the picture blows away on the wind while the rest holds, then it all gathers into the next.",
  },
  {
    title: "Yours to shape",
    body: "Feed it your logo, a word or any picture. Drag to turn it; move your pointer through the sand.",
  },
];

export default function Home() {
  return (
    <main className={styles.page}>
      <section className={styles.hero}>
        <SandHero
          className={styles.sand}
          placement="center"
          controls
          pictures={["taiji", "orb", "ripple", { text: "GRAIN" }]}
        />

        <header className={styles.nav}>
          <span className={styles.brand}>GRAIN</span>
          <nav className={styles.links}>
            <a href="#features">Features</a>
            <a href="#contact">Contact</a>
          </nav>
        </header>

        {/* visually hidden page title, for screen readers and search engines */}
        <h1 className={styles.srOnly}>Grain</h1>

        <span className={styles.scroll} aria-hidden="true">
          SCROLL
        </span>
      </section>

      <section id="features" className={styles.features}>
        {features.map((f) => (
          <article key={f.title} className={styles.card}>
            <h2>{f.title}</h2>
            <p>{f.body}</p>
          </article>
        ))}
      </section>

      <section id="contact" className={styles.contact}>
        <h2>Let&apos;s make something.</h2>
        <a className={styles.primary} href="mailto:hello@example.com">
          hello@example.com
        </a>
      </section>

      <footer className={styles.footer}>© 2026 Grain</footer>
    </main>
  );
}
