'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Car, Check, CircleCheck, Pencil, UserRound, Zap } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { ApiError, vehicleApi, type ApiVehicle } from '@/lib/api';
import { DRIVER_SETUP_KEY, PARTNER_SETUP_KEY, setDriverSetupStatus } from '@/lib/driver-setup';
import { avatarSource } from '@/lib/navigation';
import { isPresetAvatar } from '@/lib/avatars';
import AvatarPicker from './AvatarPicker';
import styles from './ProfileSetup.module.css';

const CITIES = ['Lahore', 'Karachi', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Multan', 'Peshawar', 'Quetta',
  'Sialkot', 'Gujranwala', 'Hyderabad', 'Abbottabad', 'Bahawalpur', 'Sargodha'];

const CONNECTORS = [
  { value: 'CCS2', label: 'CCS2' },
  { value: 'TYPE2', label: 'Type 2' },
  { value: 'CHADEMO', label: 'CHAdeMO' },
  { value: 'GB/T', label: 'GB/T' },
  { value: 'CCS1', label: 'CCS1' },
  { value: 'TYPE1', label: 'Type 1' },
  { value: 'TESLA', label: 'Tesla (NACS)' },
];

/** Typical specs for common EVs in Pakistan, used to pre-fill the car form. */
const POPULAR_CARS = [
  { make: 'BYD', model: 'Atto 3', battery: 60.5, connector: 'CCS2', power: 88 },
  { make: 'BYD', model: 'Seal', battery: 82.5, connector: 'CCS2', power: 150 },
  { make: 'MG', model: 'ZS EV', battery: 51, connector: 'CCS2', power: 76 },
  { make: 'Hyundai', model: 'Ioniq 5', battery: 72.6, connector: 'CCS2', power: 220 },
  { make: 'Kia', model: 'EV6', battery: 77.4, connector: 'CCS2', power: 233 },
  { make: 'Audi', model: 'e-tron', battery: 95, connector: 'CCS2', power: 150 },
  { make: 'Tesla', model: 'Model 3', battery: 60, connector: 'CCS2', power: 170 },
];

const THIS_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: THIS_YEAR - 2011 + 1 }, (_, index) => THIS_YEAR + 1 - index);

const STEPS = [
  { title: 'About you', Icon: UserRound },
  { title: 'Your car', Icon: Car },
  { title: 'Review', Icon: CircleCheck },
] as const;

/** Accepts 03xx xxxxxxx, +92 3xx xxxxxxx or another international number; returns it tidied, or null. */
export function normalizePhone(raw: string) {
  const compact = raw.replace(/[\s()-]/g, '');
  const pakistan = /^(?:\+92|0092|92|0)(3\d{9})$/.exec(compact);
  if (pakistan) return `+92 ${pakistan[1].slice(0, 3)} ${pakistan[1].slice(3)}`;
  if (/^\+[1-9]\d{7,14}$/.test(compact)) return compact;
  return null;
}

type CarForm = { make: string; model: string; year: string; battery: string; connector: string; power: string; plate: string; nickname: string };
const EMPTY_CAR: CarForm = { make: '', model: '', year: String(THIS_YEAR), battery: '', connector: 'CCS2', power: '', plate: '', nickname: '' };

type Props = {
  /** 'page' is the first-sign-in screen; 'dialog' is opened from the portal. */
  variant: 'page' | 'dialog';
  onDone: () => void;
  onSkip: () => void;
  /** Hosts and station operators skip the car step. */
  audience?: 'driver' | 'partner';
};

export default function ProfileSetup({ variant, onDone, onSkip, audience = 'driver' }: Props) {
  const auth = useAuth();
  const partner = audience === 'partner';
  const setupKey = partner ? PARTNER_SETUP_KEY : DRIVER_SETUP_KEY;
  const steps = partner ? [STEPS[0], STEPS[STEPS.length - 1]] : STEPS;
  const id = useId();
  const [step, setStep] = useState(0);
  const shownStep = partner && step === 2 ? 1 : step;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [touched, setTouched] = useState(false);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [avatar, setAvatar] = useState('');
  const [ownPhoto, setOwnPhoto] = useState<string>();
  const loadedFor = useRef<string | number>(undefined);
  useEffect(() => {
    if (!auth.user || loadedFor.current === auth.user.id) return;
    loadedFor.current = auth.user.id;
    setName(auth.user.name === auth.user.email.split('@')[0] ? '' : auth.user.name || '');
    setPhone(auth.user.phone || '');
    setCity(auth.user.city || '');
    const photo = avatarSource(auth.user.profile_image_url);
    setAvatar(photo ?? '');
    setOwnPhoto(photo && !isPresetAvatar(photo) ? photo : undefined);
  }, [auth.user]);

  const [vehicles, setVehicles] = useState<ApiVehicle[] | null>(null);
  const [vehiclesError, setVehiclesError] = useState('');
  const [car, setCar] = useState<CarForm>(EMPTY_CAR);
  const [addingCar, setAddingCar] = useState(false);
  const [skippedCar, setSkippedCar] = useState(false);
  useEffect(() => {
    if (partner) { setVehicles([]); return; }
    let active = true;
    vehicleApi.list()
      .then(rows => { if (active) { setVehicles(rows); setAddingCar(!rows.length); } })
      .catch(() => { if (active) { setVehicles([]); setAddingCar(true); setVehiclesError('We couldn’t check your saved cars.'); } });
    return () => { active = false; };
  }, [partner]);

  const heading = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    heading.current?.focus();
  }, [step]);

  const phoneValue = normalizePhone(phone);
  const aboutErrors = {
    name: name.trim().length < 2 ? 'Enter your full name.' : '',
    phone: !phone.trim() ? 'Enter your mobile number.' : !phoneValue ? 'Use a mobile number like 0300 1234567 or +92 300 1234567.' : '',
    city: city.trim().length < 2 ? 'Enter the city you mostly drive in.' : '',
  };
  const battery = Number(car.battery);
  const power = car.power ? Number(car.power) : null;
  const carErrors = {
    make: !car.make.trim() ? 'Enter the make.' : '',
    model: !car.model.trim() ? 'Enter the model.' : '',
    battery: !car.battery ? 'Enter the battery size.' : !(battery > 0 && battery <= 250) ? 'Enter a battery size between 1 and 250 kWh.' : '',
    power: power !== null && !(power > 0 && power <= 400) ? 'Enter a charging speed between 1 and 400 kW.' : '',
  };

  function fieldError(message: string, field: string) {
    return touched && message ? <span className={styles.fieldError} id={`${id}-${field}-error`}>{message}</span> : null;
  }
  function invalid(message: string, field: string) {
    return touched && message ? { 'aria-invalid': true as const, 'aria-describedby': `${id}-${field}-error` } : {};
  }

  function goTo(next: number) {
    setTouched(false);
    setError('');
    setStep(next);
  }

  async function saveAbout(event: FormEvent) {
    event.preventDefault();
    setTouched(true);
    if (Object.values(aboutErrors).some(Boolean) || !phoneValue) return;
    setBusy(true);
    setError('');
    const photoChanged = avatar && avatar !== avatarSource(auth.user?.profile_image_url);
    const failure = await auth.updateProfile({ name: name.trim(), phone: phoneValue, city: city.trim(), ...(photoChanged ? { profile_image_url: avatar } : {}) });
    setBusy(false);
    if (failure) { setError(`Your details couldn’t be saved. ${failure}`); return; }
    setPhone(phoneValue);
    goTo(partner ? 2 : 1);
  }

  async function saveCar(event: FormEvent) {
    event.preventDefault();
    if (!addingCar) { goTo(2); return; }
    setTouched(true);
    if (Object.values(carErrors).some(Boolean)) return;
    setBusy(true);
    setError('');
    try {
      const created = await vehicleApi.create({
        make: car.make.trim(),
        model: car.model.trim(),
        year: Number(car.year),
        battery_capacity_kwh: battery,
        connector_type: car.connector,
        max_power_kw: power,
        license_plate: car.plate.trim().toUpperCase() || null,
        nickname: car.nickname.trim() || null,
        is_primary: !vehicles?.length,
      });
      setVehicles(rows => [...(rows ?? []), created]);
      setAddingCar(false);
      setSkippedCar(false);
      setCar(EMPTY_CAR);
      goTo(2);
    } catch (e) {
      setError(e instanceof ApiError && e.status !== 0
        ? `Your car couldn’t be saved. ${e.detail}`
        : 'Your car couldn’t be saved right now. You can add it later from My vehicles.');
    } finally {
      setBusy(false);
    }
  }

  async function finish() {
    setBusy(true);
    setError('');
    const failure = await setDriverSetupStatus('completed', setupKey);
    if (failure) { setBusy(false); setError(`Setup couldn’t be finished. ${failure}`); return; }
    await auth.refreshUser();
    onDone();
  }

  async function skip() {
    // In the portal pop-up, closing it is enough; the reminder stays until the profile is complete.
    if (variant === 'dialog') { onSkip(); return; }
    setBusy(true);
    // Remember the choice so the first-sign-in screen doesn't come back; failures here aren't worth blocking on.
    await setDriverSetupStatus('skipped', setupKey);
    await auth.refreshUser();
    onSkip();
  }

  function pickPreset(index: string) {
    const preset = POPULAR_CARS[Number(index)];
    if (!preset) return;
    setCar(current => ({ ...current, make: preset.make, model: preset.model, battery: String(preset.battery), connector: preset.connector, power: String(preset.power) }));
  }

  const savedCars = vehicles ?? [];
  const primary = savedCars.find(vehicle => vehicle.is_primary)
    ?? savedCars.reduce<ApiVehicle | undefined>((newest, vehicle) => !newest || vehicle.id > newest.id ? vehicle : newest, undefined);

  return (
    <div className={styles.setup} data-variant={variant}>
      <ol className={styles.stepper} aria-label="Setup progress">
        {steps.map(({ title, Icon }, index) => (
          <li key={title} data-state={index < shownStep ? 'done' : index === shownStep ? 'current' : 'next'} aria-current={index === shownStep ? 'step' : undefined}>
            <span className={styles.stepDot}>{index < shownStep ? <Check size={15} aria-hidden="true" /> : <Icon size={15} aria-hidden="true" />}</span>
            <span className={styles.stepText}><small>Step {index + 1} of {steps.length}</small>{title}</span>
          </li>
        ))}
      </ol>

      {error && <p className={styles.error} role="alert">{error}</p>}

      {step === 0 && (
        <form className={styles.form} onSubmit={saveAbout} noValidate aria-labelledby={`${id}-title`}>
          <header className={styles.header}>
            <h2 id={`${id}-title`} ref={heading} tabIndex={-1}>Tell us about you</h2>
            <p>{partner ? 'Drivers and the EV Grid team use these details to reach you about bookings.' : 'Hosts and station staff use these details to confirm your bookings.'}</p>
          </header>
          <fieldset disabled={busy} className={styles.fields}>
            <label className={styles.wide}>
              <span>Full name</span>
              <input autoComplete="name" value={name} maxLength={100} placeholder="e.g. Ayesha Khan"
                onChange={e => setName(e.target.value)} {...invalid(aboutErrors.name, 'name')} />
              {fieldError(aboutErrors.name, 'name')}
            </label>
            <label>
              <span>Mobile number</span>
              <input type="tel" inputMode="tel" autoComplete="tel" value={phone} maxLength={20} placeholder="0300 1234567"
                onChange={e => setPhone(e.target.value)} onBlur={() => phoneValue && setPhone(phoneValue)} {...invalid(aboutErrors.phone, 'phone')} />
              {fieldError(aboutErrors.phone, 'phone') ?? <small>For booking updates. Never shown publicly.</small>}
            </label>
            <label>
              <span>City</span>
              <input autoComplete="address-level2" list={`${id}-cities`} value={city} maxLength={100} placeholder="e.g. Lahore"
                onChange={e => setCity(e.target.value)} {...invalid(aboutErrors.city, 'city')} />
              <datalist id={`${id}-cities`}>{CITIES.map(option => <option key={option} value={option} />)}</datalist>
              {fieldError(aboutErrors.city, 'city') ?? <small>{partner ? 'Where you mainly operate.' : 'We show chargers near you first.'}</small>}
            </label>
            <div className={styles.wide}>
              <AvatarPicker legend="Profile picture (optional)" value={avatar} onChange={setAvatar}
                current={ownPhoto ? { src: ownPhoto, label: 'Your current photo' } : undefined} />
              <small className={styles.pickerHint}>You can upload your own photo any time in Profile &amp; settings.</small>
            </div>
            <label className={styles.wide}>
              <span>Email</span>
              <input type="email" value={auth.user?.email ?? ''} readOnly aria-readonly="true" />
              <small>Your sign-in email. Change it from your account settings.</small>
            </label>
          </fieldset>
          <footer className={styles.footer}>
            <button type="button" className={styles.ghost} onClick={skip} disabled={busy}>{variant === 'dialog' ? 'Not now' : 'Skip for now'}</button>
            <button className={styles.primary} disabled={busy}>{busy ? 'Saving…' : <>Continue <ArrowRight size={16} aria-hidden="true" /></>}</button>
          </footer>
        </form>
      )}

      {step === 1 && (
        <form className={styles.form} onSubmit={saveCar} noValidate aria-labelledby={`${id}-title`}>
          <header className={styles.header}>
            <h2 id={`${id}-title`} ref={heading} tabIndex={-1}>Add your car</h2>
            <p>We match chargers to your connector and estimate charging times from your battery.</p>
          </header>

          {vehicles === null ? (
            <p className={styles.muted} aria-busy="true">Checking your saved cars&hellip;</p>
          ) : (
            <>
              {savedCars.length > 0 && (
                <ul className={styles.cars} aria-label="Your saved cars">
                  {savedCars.map(vehicle => (
                    <li key={vehicle.id}>
                      <span className={styles.carIcon}><Car size={18} aria-hidden="true" /></span>
                      <span><strong>{vehicle.nickname || `${vehicle.make} ${vehicle.model}`}</strong>
                        <small>{vehicle.year} · {vehicle.battery_capacity_kwh} kWh · {vehicle.connector_type}</small></span>
                      {vehicle.is_primary && <span className={styles.badge}>Primary</span>}
                    </li>
                  ))}
                </ul>
              )}
              {vehiclesError && <p className={styles.muted}>{vehiclesError}</p>}

              {addingCar ? (
                <fieldset disabled={busy} className={styles.fields}>
                  <label className={styles.wide}>
                    <span>Quick fill <em>(optional)</em></span>
                    <select defaultValue="" onChange={e => pickPreset(e.target.value)}>
                      <option value="">Choose a popular model&hellip;</option>
                      {POPULAR_CARS.map((preset, index) => <option key={`${preset.make} ${preset.model}`} value={index}>{preset.make} {preset.model}</option>)}
                    </select>
                    <small>Fills in typical specs. Check them against your car.</small>
                  </label>
                  <label>
                    <span>Make</span>
                    <input value={car.make} maxLength={50} placeholder="e.g. BYD" onChange={e => setCar({ ...car, make: e.target.value })} {...invalid(carErrors.make, 'make')} />
                    {fieldError(carErrors.make, 'make')}
                  </label>
                  <label>
                    <span>Model</span>
                    <input value={car.model} maxLength={50} placeholder="e.g. Atto 3" onChange={e => setCar({ ...car, model: e.target.value })} {...invalid(carErrors.model, 'model')} />
                    {fieldError(carErrors.model, 'model')}
                  </label>
                  <label>
                    <span>Year</span>
                    <select value={car.year} onChange={e => setCar({ ...car, year: e.target.value })}>
                      {YEARS.map(year => <option key={year} value={year}>{year}</option>)}
                    </select>
                  </label>
                  <label>
                    <span>Connector</span>
                    <select value={car.connector} onChange={e => setCar({ ...car, connector: e.target.value })}>
                      {CONNECTORS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                  </label>
                  <label>
                    <span>Battery size</span>
                    <span className={styles.unit}>
                      <input type="number" inputMode="decimal" min={1} max={250} step="0.1" value={car.battery} placeholder="60"
                        onChange={e => setCar({ ...car, battery: e.target.value })} {...invalid(carErrors.battery, 'battery')} />
                      <i aria-hidden="true">kWh</i>
                    </span>
                    {fieldError(carErrors.battery, 'battery')}
                  </label>
                  <label>
                    <span>Max charging speed <em>(optional)</em></span>
                    <span className={styles.unit}>
                      <input type="number" inputMode="decimal" min={1} max={400} step="0.1" value={car.power} placeholder="50"
                        onChange={e => setCar({ ...car, power: e.target.value })} {...invalid(carErrors.power, 'power')} />
                      <i aria-hidden="true">kW</i>
                    </span>
                    {fieldError(carErrors.power, 'power')}
                  </label>
                  <label>
                    <span>Number plate <em>(optional)</em></span>
                    <input value={car.plate} maxLength={20} placeholder="e.g. LEA-1234" autoCapitalize="characters" onChange={e => setCar({ ...car, plate: e.target.value })} />
                    <small>Helps hosts recognise you on arrival.</small>
                  </label>
                  <label>
                    <span>Nickname <em>(optional)</em></span>
                    <input value={car.nickname} maxLength={50} placeholder="e.g. Daily car" onChange={e => setCar({ ...car, nickname: e.target.value })} />
                  </label>
                </fieldset>
              ) : (
                <button type="button" className={styles.addAnother} onClick={() => { setAddingCar(true); setSkippedCar(false); }}>
                  + Add {savedCars.length ? 'another car' : 'a car'}
                </button>
              )}
            </>
          )}

          <footer className={styles.footer}>
            <button type="button" className={styles.ghost} onClick={() => goTo(0)} disabled={busy}><ArrowLeft size={16} aria-hidden="true" /> Back</button>
            <span className={styles.footerEnd}>
              {addingCar && <button type="button" className={styles.ghost} disabled={busy}
                onClick={() => { setSkippedCar(true); setAddingCar(false); goTo(2); }}>
                {savedCars.length ? 'Cancel' : 'Add later'}
              </button>}
              <button className={styles.primary} disabled={busy || vehicles === null}>
                {busy ? 'Saving…' : <>{addingCar ? 'Save car' : 'Continue'} <ArrowRight size={16} aria-hidden="true" /></>}
              </button>
            </span>
          </footer>
        </form>
      )}

      {step === 2 && (
        <section className={styles.form} aria-labelledby={`${id}-title`}>
          <header className={styles.header}>
            <h2 id={`${id}-title`} ref={heading} tabIndex={-1}>You&rsquo;re almost done</h2>
            <p>Check your details, then finish setup.</p>
          </header>
          <dl className={styles.review}>
            <div>
              <dt><UserRound size={16} aria-hidden="true" /> Your details</dt>
              <dd><strong>{name.trim()}</strong><span>{phoneValue ?? phone} · {city.trim()}</span><span>{auth.user?.email}</span></dd>
              <button type="button" className={styles.edit} onClick={() => goTo(0)}><Pencil size={14} aria-hidden="true" /> Edit<span className="sr-only"> your details</span></button>
            </div>
            {!partner && <div>
              <dt><Car size={16} aria-hidden="true" /> Your car</dt>
              <dd>{primary
                ? <><strong>{primary.nickname || `${primary.make} ${primary.model}`}</strong><span>{primary.year} · {primary.battery_capacity_kwh} kWh · {primary.connector_type}{savedCars.length > 1 ? ` · +${savedCars.length - 1} more` : ''}</span></>
                : <><strong>No car added</strong><span>{skippedCar ? 'You can add one any time from My vehicles.' : 'Add one to see chargers that fit.'}</span></>}</dd>
              <button type="button" className={styles.edit} onClick={() => { setAddingCar(!savedCars.length); goTo(1); }}><Pencil size={14} aria-hidden="true" /> {primary ? 'Edit' : 'Add'}<span className="sr-only"> your car</span></button>
            </div>}
          </dl>
          <p className={styles.tip}><Zap size={16} aria-hidden="true" /> {partner ? <>You can change these later in Profile &amp; settings.</> : <>You can change any of this later in Profile &amp; settings and My vehicles.</>}</p>
          <footer className={styles.footer}>
            <button type="button" className={styles.ghost} onClick={() => goTo(partner ? 0 : 1)} disabled={busy}><ArrowLeft size={16} aria-hidden="true" /> Back</button>
            <button type="button" className={styles.primary} onClick={finish} disabled={busy}>{busy ? 'Finishing…' : <>Finish setup <Check size={16} aria-hidden="true" /></>}</button>
          </footer>
        </section>
      )}
    </div>
  );
}
