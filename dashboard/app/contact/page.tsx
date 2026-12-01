import Link from "next/link";
import Logo from "../Logo";
import { BRAND, CONTACT_EMAIL } from "../legal";
import CopyEmail from "./CopyEmail";
import "./support.css";

export const metadata = { title: `Support - ${BRAND}` };

export default function Contact() {
  return (
    <main className="sup">
      <Link href="/" className="sup-brand"><Logo size={28} />{BRAND}</Link>
      <section className="sup-card">
        <h1>How can we help?</h1>
        <p className="sup-sub">Send us an email. A real person reads every message and replies, usually within a day.</p>
        <a className="sup-mail" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        <div className="sup-actions">
          <a className="btn" href={`mailto:${CONTACT_EMAIL}`}>Write an email</a>
          <CopyEmail email={CONTACT_EMAIL} />
        </div>
      </section>
      <p className="sup-foot">Already have an account? Open your <Link href="/dashboard">dashboard</Link> and use <b>Send feedback</b> in the left menu.</p>
    </main>
  );
}
