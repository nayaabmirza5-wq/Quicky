export interface ShopOperatingHoursInput {
  openTime?: string | null;
  closeTime?: string | null;
  splitShift?: {
    enabled?: boolean;
    breakStart?: string | null;
    breakEnd?: string | null;
  } | null;
  weeklyOffDays?: string[] | null;
  isClosedOverride?: boolean | null;
}

export interface ShopOperatingStatus {
  isOpen: boolean;
  nextOpenTime: string | null;
  operatingHoursLabel: string;
  closedReason?: string;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

function parseTimeToMinutes(hhmm: string | null | undefined): number | null {
  if (!hhmm) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

export function formatTime12Hour(hhmm: string | null | undefined): string | null {
  const totalMinutes = parseTimeToMinutes(hhmm);
  if (totalMinutes === null) return null;
  const hours24 = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const meridiem = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${String(hours12).padStart(2, '0')}:${String(minutes).padStart(2, '0')} ${meridiem}`;
}

function getIstClock(now: Date): { weekday: string; minutesOfDay: number } {
  // IST is fixed UTC+05:30 with no DST
  const istMs = now.getTime() + 330 * 60_000;
  const ist = new Date(istMs);
  return {
    weekday: WEEKDAYS[ist.getUTCDay()] ?? 'Monday',
    minutesOfDay: ist.getUTCHours() * 60 + ist.getUTCMinutes(),
  };
}

export function computeShopOperatingStatus(
  operatingHours?: ShopOperatingHoursInput | null,
  sellerStatus?: string | null,
  now: Date = new Date(),
): ShopOperatingStatus {
  if (sellerStatus && sellerStatus !== 'ACTIVE') {
    return {
      isOpen: false,
      nextOpenTime: null,
      operatingHoursLabel: 'Temporarily unavailable',
      closedReason: 'Shop is temporarily unavailable.',
    };
  }

  if (!operatingHours) {
    return {
      isOpen: true,
      nextOpenTime: null,
      operatingHoursLabel: '09:30 AM – 08:30 PM',
    };
  }

  const openLabel = formatTime12Hour(operatingHours.openTime) ?? '09:30 AM';
  const closeLabel = formatTime12Hour(operatingHours.closeTime) ?? '08:30 PM';
  const operatingHoursLabel = `${openLabel} – ${closeLabel}`;

  if (operatingHours.isClosedOverride) {
    return {
      isOpen: false,
      nextOpenTime: openLabel,
      operatingHoursLabel,
      closedReason: 'Shop is temporarily closed by the seller.',
    };
  }

  const { weekday, minutesOfDay } = getIstClock(now);
  const weeklyOff = (operatingHours.weeklyOffDays ?? []).map((d) => d.trim().toLowerCase());
  if (weeklyOff.includes(weekday.toLowerCase())) {
    return {
      isOpen: false,
      nextOpenTime: openLabel,
      operatingHoursLabel,
      closedReason: `Closed on ${weekday}. Opens at ${openLabel}.`,
    };
  }

  const openMin = parseTimeToMinutes(operatingHours.openTime);
  const closeMin = parseTimeToMinutes(operatingHours.closeTime);
  if (openMin !== null && closeMin !== null) {
    const withinHours = closeMin >= openMin
      ? minutesOfDay >= openMin && minutesOfDay < closeMin
      : minutesOfDay >= openMin || minutesOfDay < closeMin;
    if (!withinHours) {
      return {
        isOpen: false,
        nextOpenTime: openLabel,
        operatingHoursLabel,
        closedReason: `Shop closed • Opens ${openLabel}`,
      };
    }
  }

  if (operatingHours.splitShift?.enabled) {
    const breakStart = parseTimeToMinutes(operatingHours.splitShift.breakStart);
    const breakEnd = parseTimeToMinutes(operatingHours.splitShift.breakEnd);
    if (breakStart !== null && breakEnd !== null && minutesOfDay >= breakStart && minutesOfDay < breakEnd) {
      const resumeLabel = formatTime12Hour(operatingHours.splitShift.breakEnd) ?? openLabel;
      return {
        isOpen: false,
        nextOpenTime: resumeLabel,
        operatingHoursLabel,
        closedReason: `Mid-day break • Reopens ${resumeLabel}`,
      };
    }
  }

  return {
    isOpen: true,
    nextOpenTime: null,
    operatingHoursLabel,
  };
}
