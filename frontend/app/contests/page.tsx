import type { Metadata } from "next";
import Link from "next/link";

import { GoatEmblem } from "@/components/goat-emblem";
import { ArrowRightIcon, SnowflakeIcon } from "@/components/icons";

export const metadata: Metadata = {
  title: "Конкурсы",
};

const SEASON_STEPS = [
  {
    title: "Темы конкурсов",
    text: "Скоро объявим номинации зимнего сезона.",
  },
  {
    title: "Приём работ",
    text: "Здесь появятся условия участия и форма заявки.",
  },
  {
    title: "Итоги сезона",
    text: "Голосование и имена победителей — впереди.",
  },
];

export default function ContestsPage() {
  return (
    <div className="page contests-page">
      <section className="contests-hero" aria-labelledby="contests-hero-title">
        <div className="contests-hero__copy">
          <p className="eyebrow">
            <SnowflakeIcon width={15} height={15} />
            Зимний сезон · 2026 / 2027
          </p>

          <h1 id="contests-hero-title" className="contests-hero__title">
            <span className="grad-gold">Год Козы</span>
            <span>— время зимних чудес</span>
          </h1>

          <p className="lead">
            Совсем скоро здесь откроются новогодние конкурсы NY27. А пока загляните в
            медиатеку — загружайте любимые фото и видео и вдохновляйтесь зимним настроением.
          </p>

          <div className="contests-hero__actions">
            <Link className="button button--gold" href="/media">
              Открыть медиатеку
              <ArrowRightIcon width={18} height={18} />
            </Link>
            <a className="button button--ghost" href="#coming-soon">
              О конкурсах
            </a>
          </div>

          <ul className="season-facts" aria-label="Зимний сезон 2027">
            <li>
              <strong>2027</strong>
              <span>Год Козы по восточному календарю</span>
            </li>
            <li>
              <strong>Скоро</strong>
              <span>Открытие приёма работ</span>
            </li>
          </ul>
        </div>

        <div className="hero-art" aria-hidden="true">
          <span className="hero-art__flake hero-art__flake--one">
            <SnowflakeIcon width={30} height={30} />
          </span>
          <span className="hero-art__flake hero-art__flake--two">
            <SnowflakeIcon width={18} height={18} />
          </span>
          <span className="hero-art__flake hero-art__flake--three">
            <SnowflakeIcon width={22} height={22} />
          </span>
          <div className="hero-art__ring">
            <GoatEmblem className="hero-art__goat" />
          </div>
          <p className="hero-art__caption">2027 · Год Козы</p>
        </div>

        <svg
          className="hero-hills"
          viewBox="0 0 1200 190"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M0 120C170 70 310 150 520 112 720 76 840 148 1200 88V190H0Z"
            fill="rgba(255,255,255,0.035)"
          />
          <path
            d="M0 158C240 106 420 178 640 142 860 108 1010 164 1200 128V190H0Z"
            fill="rgba(255,255,255,0.055)"
          />
        </svg>
      </section>

      <section id="coming-soon" className="coming-soon" aria-labelledby="coming-soon-title">
        <div className="coming-soon__header">
          <div>
            <p className="eyebrow">Конкурсы</p>
            <h2 id="coming-soon-title" className="section-title">
              Первый сезон уже готовится
            </h2>
          </div>
          <span className="status-pill">
            <span className="status-pill__dot" aria-hidden="true" />
            В подготовке
          </span>
        </div>

        <p className="coming-soon__text">
          Мы готовим новогодние конкурсы: темы, условия участия и приём работ появятся в
          этом разделе. Пока здесь только заготовка — зато медиатека уже ждёт ваши зимние
          кадры.
        </p>

        <ul className="coming-soon__grid">
          {SEASON_STEPS.map((step, index) => (
            <li key={step.title} className="coming-soon__card">
              <span className="coming-soon__num">{String(index + 1).padStart(2, "0")}</span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </li>
          ))}
        </ul>

        <p className="coming-soon__hint">
          Материалы для будущих заявок уже можно загрузить в{" "}
          <Link href="/media">Медиатеку</Link>.
        </p>
      </section>
    </div>
  );
}
