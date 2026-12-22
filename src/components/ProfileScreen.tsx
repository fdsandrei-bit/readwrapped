import { useState } from 'react';
import { DEFAULT_COUNTRY, profileCountryOptions } from '../data/benchmarks';
import type { Profile } from '../types';

interface Props {
  initial: Profile | null;
  onSubmit: (profile: Profile) => void;
  onCancel?: () => void;
  /** conta na nuvem ativa: muda o texto sobre onde ficam os dados */
  cloud?: boolean;
}

export function ProfileScreen({ initial, onSubmit, onCancel, cloud }: Props) {
  const [name, setName] = useState(initial?.name ?? '');
  const [age, setAge] = useState(initial ? String(initial.age) : '');
  const [country, setCountry] = useState(initial?.countryCode ?? DEFAULT_COUNTRY);
  const [errors, setErrors] = useState<{ name?: string; age?: string }>({});
  const options = profileCountryOptions();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const next: { name?: string; age?: string } = {};
    const trimmed = name.trim();
    const ageNum = Number(age);
    if (!trimmed) next.name = 'Conte como podemos te chamar.';
    if (!age.trim() || !Number.isInteger(ageNum) || ageNum < 5 || ageNum > 120) next.age = 'Informe uma idade entre 5 e 120 anos.';
    setErrors(next);
    if (next.name || next.age) return;
    onSubmit({ name: trimmed, age: ageNum, countryCode: country, createdAt: initial?.createdAt ?? new Date().toISOString() });
  }

  return (
    <section className="screen profile" aria-labelledby="profile-title">
      <div className="hero">
        <p className="eyebrow">Meu Ano em Livros</p>
        <h1 id="profile-title">{initial ? 'Editar perfil' : 'Vamos começar'}</h1>
        <p className="lead">Conte um pouco sobre você. Usamos isso só para personalizar e comparar a sua leitura. {cloud ? 'Seus dados ficam salvos na sua conta.' : 'Os dados ficam neste navegador.'}</p>
      </div>

      <form className="card form" onSubmit={submit} noValidate>
        <label className="field">
          <span>Seu nome</span>
          <input
            type="text"
            name="name"
            autoComplete="given-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? 'err-name' : undefined}
          />
          {errors.name && (
            <small id="err-name" className="error" role="alert">
              {errors.name}
            </small>
          )}
        </label>

        <label className="field">
          <span>Sua idade</span>
          <input
            type="number"
            name="age"
            inputMode="numeric"
            min={5}
            max={120}
            value={age}
            onChange={(e) => setAge(e.target.value)}
            aria-invalid={!!errors.age}
            aria-describedby={errors.age ? 'err-age' : undefined}
          />
          {errors.age && (
            <small id="err-age" className="error" role="alert">
              {errors.age}
            </small>
          )}
        </label>

        <label className="field">
          <span>Seu país</span>
          <select name="country" value={country} onChange={(e) => setCountry(e.target.value)}>
            {options.map((c) => (
              <option key={c.countryCode} value={c.countryCode}>
                {c.countryName}
              </option>
            ))}
          </select>
          <small className="hint">O Brasil é a comparação padrão. Você poderá comparar com outros países nos resultados.</small>
        </label>

        <div className="actions">
          {onCancel && (
            <button type="button" className="btn ghost" onClick={onCancel}>
              Cancelar
            </button>
          )}
          <button type="submit" className="btn primary">
            {initial ? 'Salvar' : 'Continuar'}
          </button>
        </div>
      </form>
    </section>
  );
}
