const {
    normalizeText,
    shiftDate,
    parseSpanishDateText
} = require('./telegramTextAndDates');

const {
    getElSalvadorNowSql,
    addMinutesToSvSql
} = require('./mibotNotifierService');

const PRIORIDAD_META = {
    urgente: { label: 'URGENTE', emoji: '🔥' },
    alta: { label: 'ALTA', emoji: '🟠' },
    media: { label: 'MEDIA', emoji: '🔵' },
    baja: { label: 'BAJA', emoji: '⚪' }
};

const WEEKDAY_INDEX = {
    domingo: 0,
    lunes: 1,
    martes: 2,
    miercoles: 3,
    jueves: 4,
    viernes: 5,
    sabado: 6
};

const NAME_STOP_TOKENS = new Set([
    'de', 'del', 'la', 'las', 'el', 'los', 'y', 'e', 'o', 'a', 'en', 'por',
    'para', 'con', 'sin', 'que', 'una', 'uno', 'san', 'sipe', 'admin', 'bot'
]);

function formatShortDM(ymd) {
    const clean = String(ymd || '').slice(0, 10);
    const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${m[3]}/${m[2]}` : clean;
}

function format12HourTime(hhmm) {
    if (!hhmm) return '';
    const m = String(hhmm).trim().match(/^(\d{1,2}):(\d{2})/);
    if (!m) return String(hhmm);
    let h = parseInt(m[1], 10);
    const min = m[2];
    const ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${String(h).padStart(2, '0')}:${min} ${ap}`;
}

/**
 * Aplica heurística de período horario (AM/PM/mañana/tarde/noche) a una hora en español
 */
function resolveSpanishHour24(rawHour, periodRaw = '', hasExplicit24hMinutes = false) {
    let h = Number(rawHour);
    if (!Number.isFinite(h) || h < 0 || h > 23) return null;
    const period = String(periodRaw || '').toLowerCase().replace(/[\s.]/g, '').trim();
    if (period.startsWith('pm') || period === 'tarde' || period === 'noche') {
        if (h < 12) h += 12;
    } else if (period.startsWith('am') || period === 'manana') {
        if (h === 12) h = 0;
    } else if (!hasExplicit24hMinutes && h >= 1 && h <= 6) {
        // En horario laboral salvadoreño, "a las 2" / "a las 3 y media" suele significar PM
        h += 12;
    }
    return h >= 0 && h <= 23 ? h : null;
}

/**
 * Resuelve un día del mes sin mes explícito ("el 25", "para el 5") al próximo día válido
 */
function resolveBareDayOfMonth(dayNum, todaySv) {
    const d = Number(dayNum);
    if (!Number.isFinite(d) || d < 1 || d > 31) return null;
    const [yy, mm, dd] = String(todaySv || '').split('-').map(Number);
    if (!yy || !mm || !dd) return null;

    let targetYear = yy;
    let targetMonth = mm;
    if (d < dd) {
        targetMonth += 1;
        if (targetMonth > 12) {
            targetMonth = 1;
            targetYear += 1;
        }
    }
    const maxDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
    if (d > maxDay) return null;
    return `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * Extrae hora (HH:mm) y fecha (YYYY-MM-DD) de texto en español sin depender de timezone del host.
 * Soporta expresiones naturales, horas coloquiales ("2 y media", "mediodía"), desplazamientos relativos
 * ("en 30 minutos", "en 2 horas", "en media hora") y hora digitada libremente.
 */
function extractDateAndTimeFromSpanish(rawText = '', referenceNowSv = null, options = {}) {
    const refNow = referenceNowSv || getElSalvadorNowSql();
    const todaySv = String(refNow).slice(0, 10);
    const curHour = Number(String(refNow).slice(11, 13)) || 8;
    const curMin = Number(String(refNow).slice(14, 16)) || 0;
    const norm = normalizeText(rawText);
    const rawForTime = String(rawText || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');

    let timeHHMM = null;
    let timeExplicit = false;
    let targetDate = null;
    let dateExplicit = false;
    let isRelativeTime = false;

    // 0. Desplazamientos relativos en minutos / horas ("en 30 minutos", "en media hora", "en 2 horas", "dentro de 1h30")
    let relativeMinutes = null;
    const relHourMinMatch = rawForTime.match(/\b(?:en|dentro\s+de)\s+(\d{1,2})\s*(?:horas?|hrs?|h)\s*(?:y\s*)?(\d{1,2})\s*(?:minutos?|mins?|m)?\b/i);
    const relHourHalfMatch = rawForTime.match(/\b(?:en|dentro\s+de)\s+(?:(\d{1,2}|una?)\s+horas?\s+y\s+media|hora\s+y\s+media)\b/i);
    const relHalfHourMatch = rawForTime.match(/\b(?:en|dentro\s+de)\s+media\s+hora\b/i);
    const relHoursOnlyMatch = rawForTime.match(/\b(?:en|dentro\s+de)\s+(\d{1,2}|una?)\s*(?:horas?|hrs?)\b/i);
    const relShortHoursMatch = rawForTime.match(/\b(?:en|dentro\s+de)\s+(\d{1,2})h\b/i);
    const relMinsOnlyMatch = rawForTime.match(/\b(?:en|dentro\s+de)\s+(\d{1,3})\s*(?:minutos?|mins?|m)\b/i);

    if (relHourMinMatch) {
        const hrs = parseInt(relHourMinMatch[1], 10);
        const mins = parseInt(relHourMinMatch[2], 10);
        if (hrs >= 0 && hrs <= 72 && mins >= 0 && mins <= 59) {
            relativeMinutes = hrs * 60 + mins;
        }
    } else if (relHourHalfMatch) {
        const hrsRaw = relHourHalfMatch[1];
        const hrs = !hrsRaw || /^una?$/i.test(hrsRaw) ? 1 : parseInt(hrsRaw, 10);
        if (hrs >= 1 && hrs <= 72) relativeMinutes = hrs * 60 + 30;
    } else if (relHalfHourMatch) {
        relativeMinutes = 30;
    } else if (relHoursOnlyMatch) {
        const hrs = /^una?$/i.test(relHoursOnlyMatch[1]) ? 1 : parseInt(relHoursOnlyMatch[1], 10);
        if (hrs >= 1 && hrs <= 72) relativeMinutes = hrs * 60;
    } else if (relShortHoursMatch) {
        const hrs = parseInt(relShortHoursMatch[1], 10);
        if (hrs >= 1 && hrs <= 72) relativeMinutes = hrs * 60;
    } else if (relMinsOnlyMatch) {
        const mins = parseInt(relMinsOnlyMatch[1], 10);
        if (mins >= 1 && mins <= 720) relativeMinutes = mins;
    }

    if (relativeMinutes && relativeMinutes > 0) {
        const shiftedSql = addMinutesToSvSql(refNow, relativeMinutes);
        if (shiftedSql) {
            targetDate = shiftedSql.slice(0, 10);
            timeHHMM = shiftedSql.slice(11, 16);
            dateExplicit = true;
            timeExplicit = true;
            isRelativeTime = true;
            return {
                todaySv,
                targetDate,
                dateExplicit,
                timeHHMM,
                timeExplicit,
                isRelativeTime
            };
        }
    }

    // 1. Detección de expresiones coloquiales de hora ("al mediodía", "medianoche", "2 y media", "10 y cuarto", "4 menos cuarto")
    if (/\b(?:al\s+|a\s+)?(?:mediodia|medio\s+dia)\b/i.test(rawForTime)) {
        timeHHMM = '12:00';
        timeExplicit = true;
    } else if (/\b(?:a\s+)?(?:medianoche|media\s+noche)\b/i.test(rawForTime)) {
        timeHHMM = '00:00';
        timeExplicit = true;
    }

    if (!timeExplicit) {
        const fracMatch = rawForTime.match(
            /\b(?:a\s+las?|para\s+las?|alas|las)?\s*(\d{1,2})\s+(y\s+media|y\s+cuarto|menos\s+cuarto|en\s+punto)(?:\s*(?:(am|pm|a\.\s*m\.?|p\.\s*m\.?)|de\s+la\s+(manana|tarde|noche)))?\b/i
        );
        if (fracMatch) {
            const rawH = parseInt(fracMatch[1], 10);
            const frac = fracMatch[2].toLowerCase().replace(/\s+/g, ' ');
            const period = fracMatch[3] || fracMatch[4] || '';
            const baseH = resolveSpanishHour24(rawH, period, false);
            if (baseH !== null) {
                let totalMins = baseH * 60;
                if (frac === 'y media') totalMins += 30;
                else if (frac === 'y cuarto') totalMins += 15;
                else if (frac === 'menos cuarto') totalMins = (totalMins - 15 + 1440) % 1440;
                const hh = Math.floor(totalMins / 60) % 24;
                const mm = totalMins % 60;
                timeHHMM = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
                timeExplicit = true;
            }
        }
    }

    // 2. Detección de hora numérica explícita ("10:30 am", "2.30 pm", "3pm", "14h30", "a las 3 de la tarde", "15:00", "9 de la mañana")
    if (!timeExplicit) {
        const timeSpecs = [
            {
                re: /\b(?:a\s+las?|para\s+las?|alas|las)?\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.\s*m\.?|p\.\s*m\.?)\b/i,
                has24hMin: false
            },
            {
                re: /\b(\d{1,2})\s*h\s*(\d{2})\b/i,
                has24hMin: true
            },
            {
                re: /\b(?:a\s+las?|a\s+la|para\s+las?|alas|las)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(?:de\s+la\s+(manana|tarde|noche)|hrs?|horas?)?\b/i,
                has24hMin: false
            },
            {
                re: /\b(\d{1,2})(?:[:.](\d{2}))?\s+de\s+la\s+(manana|tarde|noche)\b/i,
                has24hMin: false
            },
            {
                re: /\b(\d{1,2}):(\d{2})\s*(?:hrs?|horas?)?\b/i,
                has24hMin: true
            }
        ];

        for (const spec of timeSpecs) {
            const m = rawForTime.match(spec.re);
            if (m) {
                const rawH = parseInt(m[1], 10);
                const min = m[2] ? parseInt(m[2], 10) : 0;
                const period = m[3] || '';
                if (rawH >= 0 && rawH <= 23 && min >= 0 && min <= 59) {
                    const h = resolveSpanishHour24(rawH, period, Boolean(spec.has24hMin || (m[2] && !period)));
                    if (h !== null) {
                        timeHHMM = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
                        timeExplicit = true;
                        break;
                    }
                }
            }
        }
    }

    // 3. Detección de hora digitada directa cuando el bot pidió explícitamente la hora (ej: "14 30", "3", "9", "16")
    if (!timeExplicit && options && options.allowBareHour) {
        const strippedDateWords = rawForTime
            .replace(/\b(?:para\s+)?(?:pasado\s+manana|manana|hoy|ahora|ahorita)\b/gi, ' ')
            .replace(/\b(?:para\s+)?(?:el|este|proximo)\s+(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/gi, ' ')
            .replace(/\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/gi, ' ')
            .replace(/\b(?:el\s+)?\d{1,2}\s+de\s+[a-z]+(?:\s+(?:de|del)\s+\d{4})?\b/gi, ' ')
            .replace(/\b(?:para\s+)?(?:el|dia)\s+\d{1,2}\b/gi, ' ')
            .replace(/\b(?:a\s+las?|para\s+las?|las|mejor|cambiala|cambialo|mover|reprogramar|hora|fecha)\b/gi, ' ')
            .replace(/[,.;]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();

        const bareMatch = strippedDateWords.match(/^(\d{1,2})(?:[\s:.](\d{2}))?$/);
        if (bareMatch) {
            const rawH = parseInt(bareMatch[1], 10);
            const min = bareMatch[2] ? parseInt(bareMatch[2], 10) : 0;
            if (rawH >= 0 && rawH <= 23 && min >= 0 && min <= 59) {
                const h = resolveSpanishHour24(rawH, '', Boolean(bareMatch[2] && rawH >= 13));
                if (h !== null) {
                    timeHHMM = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
                    timeExplicit = true;
                }
            }
        }
    }

    // 4. Franjas horarias naturales si no se indicó hora exacta ("en la tarde", "por la mañana", "en la noche")
    if (!timeExplicit) {
        if (/\b(?:por|en)\s+la\s+tarde\b/i.test(rawForTime)) {
            timeHHMM = '14:00';
            timeExplicit = true;
        } else if (/\b(?:(?:por|en)\s+la\s+manana|temprano)\b/i.test(rawForTime)) {
            timeHHMM = '08:00';
            timeExplicit = true;
        } else if (/\b(?:por|en)\s+la\s+noche\b/i.test(rawForTime)) {
            timeHHMM = '19:00';
            timeExplicit = true;
        }
    }

    // 5. Detección de fecha explícita (evitando confundir "de/por/en la manana" con "mañana")
    const normWithoutPeriodOfDay = norm.replace(/\b(?:de|por|en)\s+la\s+manana\b/gi, ' ');

    if (/\bpasado\s+manana\b/i.test(normWithoutPeriodOfDay)) {
        targetDate = shiftDate(todaySv, 2);
        dateExplicit = true;
    } else if (/\bmanana\b/i.test(normWithoutPeriodOfDay)) {
        targetDate = shiftDate(todaySv, 1);
        dateExplicit = true;
    } else if (/\b(?:para\s+)?(?:hoy|ahora|ahorita)\b/i.test(normWithoutPeriodOfDay)) {
        targetDate = todaySv;
        dateExplicit = true;
    } else if (/\ben\s+una\s+semana\b/i.test(normWithoutPeriodOfDay)) {
        targetDate = shiftDate(todaySv, 7);
        dateExplicit = true;
    } else {
        const inDaysMatch = normWithoutPeriodOfDay.match(/\ben\s+(\d{1,2})\s+dias?\b/i);
        if (inDaysMatch) {
            targetDate = shiftDate(todaySv, Math.min(90, Math.max(1, parseInt(inDaysMatch[1], 10))));
            dateExplicit = true;
        } else {
            const explicitSpanDate = parseSpanishDateText(rawText, todaySv);
            if (explicitSpanDate) {
                targetDate = explicitSpanDate;
                dateExplicit = true;
            } else {
                const shortDmMatch = rawForTime.match(/(?:^|[^\d/-])(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2}))?(?=$|[^\d/-])/);
                if (shortDmMatch) {
                    const sd = parseInt(shortDmMatch[1], 10);
                    const sm = parseInt(shortDmMatch[2], 10);
                    const [curY, curM, curD] = todaySv.split('-').map(Number);
                    let sy = shortDmMatch[3] ? (2000 + parseInt(shortDmMatch[3], 10)) : curY;
                    if (!shortDmMatch[3] && (sm < curM || (sm === curM && sd < curD))) {
                        sy = curY + 1;
                    }
                    if (sm >= 1 && sm <= 12 && sd >= 1 && sd <= 31) {
                        const maxD = new Date(Date.UTC(sy, sm, 0)).getUTCDate();
                        if (sd <= maxD) {
                            targetDate = `${sy}-${String(sm).padStart(2, '0')}-${String(sd).padStart(2, '0')}`;
                            dateExplicit = true;
                        }
                    }
                }
                if (!dateExplicit) {
                    const bareDayMatch = rawForTime.match(
                        /\b(?:para\s+)?(?:el|dia)\s+(\d{1,2})(?!\s*(?:am|pm|a\.\s*m|p\.\s*m|:|\.|h\b|hrs?|horas?|de\s+la\s+|de\s+[a-z]))\b/i
                    );
                    if (bareDayMatch) {
                        const resolvedDay = resolveBareDayOfMonth(parseInt(bareDayMatch[1], 10), todaySv);
                        if (resolvedDay) {
                            targetDate = resolvedDay;
                            dateExplicit = true;
                        }
                    }
                }
                if (!dateExplicit) {
                    const weekdayMatch = normWithoutPeriodOfDay.match(/\b(?:el\s+|este\s+|proximo\s+)?(lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/i);
                    if (weekdayMatch) {
                        const targetDow = WEEKDAY_INDEX[weekdayMatch[1].toLowerCase()];
                        const [yy, mm, dd] = todaySv.split('-').map(Number);
                        const curDow = new Date(Date.UTC(yy, mm - 1, dd)).getUTCDay();
                        let delta = (targetDow - curDow + 7) % 7;
                        if (delta === 0 || /\bproximo\b/i.test(weekdayMatch[0])) {
                            delta = delta === 0 ? 7 : delta;
                        }
                        targetDate = shiftDate(todaySv, delta);
                        dateExplicit = true;
                    }
                }
            }
        }
    }

    if (!dateExplicit) {
        if (timeExplicit) {
            const [th, tm] = timeHHMM.split(':').map(Number);
            const isLaterToday = th > curHour || (th === curHour && tm > curMin + 5);
            targetDate = isLaterToday ? todaySv : shiftDate(todaySv, 1);
        } else {
            targetDate = shiftDate(todaySv, 1);
        }
    }

    return {
        todaySv,
        targetDate,
        dateExplicit,
        timeHHMM: timeHHMM || null,
        timeExplicit,
        isRelativeTime
    };
}

/**
 * Fallback ligero con Gemini Flash-Lite para frases muy coloquiales o ambiguas de fecha/hora
 * cuando el parser determinista (<5ms) no logró extraer una fecha ni hora explícita.
 */
async function parseNaturalScheduleWithGemini(rawText = '', referenceNowSv = null, options = {}) {
    if (options.skipAiFallback) return null;
    if (process.env.NODE_TEST_CONTEXT || process.argv.includes('--test') || process.execArgv.includes('--test')) {
        return null;
    }
    const cleanText = String(rawText || '').trim();
    if (cleanText.length < 3) return null;

    try {
        const { generateWithGeminiFallback } = require('./telegramGeminiService');
        const refNow = referenceNowSv || getElSalvadorNowSql();
        const [yy, mm, dd] = refNow.slice(0, 10).split('-').map(Number);
        const dayNames = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
        const dowName = dayNames[new Date(Date.UTC(yy, mm - 1, dd)).getUTCDay()] || '';

        const prompt = [
            `Fecha y hora actual en El Salvador (UTC-6): ${refNow} (${dowName}).`,
            `Extrae la fecha, hora, título opcional y frecuencia del siguiente mensaje de usuario en español para programar o reprogramar un recordatorio.`,
            `Responde EXCLUSIVAMENTE en JSON válido con las llaves:`,
            `{"understood": boolean, "date": "YYYY-MM-DD" | null, "time": "HH:mm" | null, "title": string | null, "frecuencia": "UNA_VEZ" | "DIARIO" | "SEMANAL" | null}`,
            `Reglas: formato 24h en "time"; si el usuario solo dijo hora sin fecha, deja "date": null; si solo dijo fecha sin hora, deja "time": null; si no expresa ninguna fecha ni hora, devuelve understood=false.`,
            `Mensaje del usuario: "${cleanText.replace(/"/g, '\\"')}"`
        ].join('\n');

        const aiPromise = generateWithGeminiFallback({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            config: {
                responseMimeType: 'application/json',
                temperature: 0.1
            },
            logPrefix: '[MiBot-NLU]'
        });
        const timeoutPromise = new Promise((resolve) => setTimeout(() => resolve(null), 10500));
        const res = await Promise.race([aiPromise, timeoutPromise]);
        if (!res || !res.text) return null;

        const jsonStr = res.text.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
        const parsed = JSON.parse(jsonStr);
        if (!parsed || !parsed.understood) return null;

        const validDate = typeof parsed.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date.trim())
            ? parsed.date.trim()
            : null;
        const validTime = typeof parsed.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(parsed.time.trim())
            ? parsed.time.trim()
            : null;
        if (!validDate && !validTime) return null;

        const validFreq = ['UNA_VEZ', 'DIARIO', 'SEMANAL'].includes(String(parsed.frecuencia || '').toUpperCase())
            ? String(parsed.frecuencia).toUpperCase()
            : null;

        return {
            targetDate: validDate,
            dateExplicit: Boolean(validDate),
            timeHHMM: validTime,
            timeExplicit: Boolean(validTime),
            title: typeof parsed.title === 'string' && parsed.title.trim().length >= 3 ? parsed.title.trim() : null,
            frecuencia: validFreq,
            source: 'gemini'
        };
    } catch (_) {
        return null;
    }
}

/**
 * Busca candidatos que coincidan con un segmento textual de nombres
 */
function buildCandidateSearchTokens(candidate) {
    const tokens = [];
    const rawNames = [
        candidate.nombre,
        candidate.username,
        candidate.telegram_username ? String(candidate.telegram_username).replace(/^@/, '') : null
    ].filter(Boolean);

    const fullNorm = normalizeText(candidate.nombre || '');
    if (fullNorm) tokens.push({ value: fullNorm, weight: fullNorm.length + 10 });

    for (const src of rawNames) {
        const clean = normalizeText(src);
        for (const tok of clean.split(/\s+/)) {
            if (tok.length >= 3 && !NAME_STOP_TOKENS.has(tok)) {
                tokens.push({ value: tok, weight: tok.length });
            }
        }
    }

    // Eliminar duplicados preservando mayor peso
    const unique = new Map();
    for (const t of tokens) {
        if (!unique.has(t.value) || unique.get(t.value) < t.weight) {
            unique.set(t.value, t.weight);
        }
    }
    return [...unique.entries()].map(([value, weight]) => ({ value, weight }));
}

function matchSingleCandidateSegment(segment, candidates = []) {
    const normSeg = normalizeText(segment).replace(/^@+/, '').trim();
    if (!normSeg || normSeg.length < 3) return null;

    let best = null;
    let bestScore = 0;

    for (const cand of candidates) {
        const candTokens = buildCandidateSearchTokens(cand);
        const fullNorm = normalizeText(cand.nombre || '');
        if (fullNorm && normSeg === fullNorm) {
            return cand;
        }
        for (const tok of candTokens) {
            if (normSeg === tok.value) {
                const score = tok.weight + 20;
                if (score > bestScore) {
                    bestScore = score;
                    best = cand;
                }
            } else if (normSeg.includes(tok.value) && tok.value.length >= 4) {
                const score = tok.weight;
                if (score > bestScore) {
                    bestScore = score;
                    best = cand;
                }
            }
        }
    }

    return best;
}

function splitAndMatchCandidates(chunkText, candidates = []) {
    const parts = String(chunkText || '')
        .split(/\s*(?:,|;|\by\b|\be\b)\s*/i)
        .map(s => s.trim())
        .filter(Boolean);

    const matched = [];
    const seenKeys = new Set();
    let unmatchedCount = 0;

    for (const part of parts) {
        const found = matchSingleCandidateSegment(part, candidates);
        if (found) {
            if (!seenKeys.has(found.key)) {
                seenKeys.add(found.key);
                matched.push(found);
            }
        } else {
            unmatchedCount += 1;
        }
    }

    return { matched, unmatchedCount };
}

/**
 * Limpia frases de fecha, hora, prioridad y conectores del título extraído
 */
function cleanExtractedTitle(rawBody = '') {
    const text = String(rawBody || '').trim()
        .replace(/^[:\-\s]+/, '')
        .replace(/^(?:de|que|sobre)\s+(?=[a-zA-ZáéíóúñÁÉÍÓÚÑ])/i, '')
        .replace(/^para\s+(?=[a-zA-ZáéíóúñÁÉÍÓÚÑ]+(?:ar|er|ir)\b)/i, '')
        .replace(/\b(?:con\s+prioridad\s+|prioridad\s+)?(?:urgente|alta|alta\s+prioridad|prioridad\s+alta|media|baja)\b/gi, ' ')
        .replace(/\b(?:en|dentro\s+de)\s+(?:\d{1,2}\s*(?:horas?|hrs?|h)\s*(?:y\s*)?(?:\d{1,2}\s*(?:minutos?|mins?|m)?|media)?|(?:una?\s+)?horas?\s+y\s+media|media\s+hora|\d{1,2}\s*(?:horas?|hrs?|h)|\d{1,3}\s*(?:minutos?|mins?|m)|una\s+semana)\b/gi, ' ')
        .replace(/\b(?:al\s+|a\s+)?(?:mediod[ií]a|medio\s+d[ií]a|medianoche|media\s+noche)\b/gi, ' ')
        .replace(/\b(?:a\s+las?|para\s+las?|alas|las)?\s*\d{1,2}\s+(?:y\s+media|y\s+cuarto|menos\s+cuarto|en\s+punto)(?:\s*(?:am|pm|a\.?\s*m\.?|p\.?\s*m\.?|de\s+la\s+(?:mañana|manana|tarde|noche)))?\b/gi, ' ')
        .replace(/\b(?:por|en)\s+la\s+(?:mañana|manana|tarde|noche)\b/gi, ' ')
        .replace(/\b(?:para\s+)?(?:pasado\s+manana|pasado\s+mañana|mañana|manana|hoy|ahorita)\b/gi, ' ')
        .replace(/\b(?:para\s+)?(?:el|este|pr[oó]ximo)\s+(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)\b/gi, ' ')
        .replace(/\ben\s+\d{1,2}\s+d[ií]as?\b/gi, ' ')
        .replace(/\b(?:para\s+el\s+)?\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/gi, ' ')
        .replace(/\b(?:para\s+el\s+)?\d{1,2}\s+de\s+[a-záéíóú]+(?:\s+(?:de|del)\s+\d{4})?\b/gi, ' ')
        .replace(/\b(?:para\s+)?(?:el|d[ií]a)\s+\d{1,2}\b/gi, ' ')
        .replace(/\b(?:a\s+las?|para\s+las?|a\s+la|alas)\s+\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm|a\.?\s*m\.?|p\.?\s*m\.?|de\s+la\s+(?:mañana|manana|tarde|noche)|hrs?|horas?)?\b/gi, ' ')
        .replace(/\b\d{1,2}(?:[:.]\d{2})?\s+(?:de\s+la\s+(?:mañana|manana|tarde|noche))\b/gi, ' ')
        .replace(/\b\d{1,2}\s*h\s*\d{2}\b/gi, ' ')
        .replace(/\b\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm|a\.?\s*m\.?|p\.?\s*m\.?)\b/gi, ' ')
        .replace(/\b\d{1,2}:\d{2}\s*(?:hrs?|horas?)?\b/gi, ' ')
        .replace(/\b(?:todos\s+los\s+d[ií]as|diario|diariamente|cada\s+semana|semanal(?:mente)?|una\s+sola\s+vez)\b/gi, ' ')
        .replace(/\s+(?:el|la|para|con|por|en|a)\s*$/i, '')
        .replace(/\s+/g, ' ')
        .trim();

    return text;
}

function inferTaskCategory(rawText = '', defaultCat = 'Operaciones') {
    const norm = normalizeText(rawText);
    if (/\b(pago|pagos|banco|bancos|cheque|cheques|transferencia|factura|facturas|abono|contab|concilia|cxp|cxc|impuesto|iva|alcaldia)\b/i.test(norm)) {
        return 'Finanzas';
    }
    if (/\b(reparar|mantenimiento|bomba|dispensador|tanque|electric|planta|inversor|panel|solar|bateria|fuga|pintura)\b/i.test(norm)) {
        return 'Mantenimiento';
    }
    if (/\b(rrhh|empleado|planilla|contrato|permiso|cumpleanos|isss|afp|vacaciones)\b/i.test(norm)) {
        return 'Administrativo';
    }
    if (/\b(sistema|bot|telegram|servidor|internet|red|correo|pos|software)\b/i.test(norm)) {
        return 'Sistemas';
    }
    return defaultCat;
}

function inferPriority(rawText = '') {
    const norm = normalizeText(rawText);
    if (/\b(urgente|inmediato|inmediata|ya mismo|emergencia|critico|critica)\b/i.test(norm)) return 'urgente';
    if (/\b(prioridad alta|alta prioridad|muy importante|alta)\b/i.test(norm)) return 'alta';
    if (/\b(prioridad baja|baja prioridad|cuando pueda|baja)\b/i.test(norm)) return 'baja';
    return 'media';
}

/**
 * Parsea un comando o frase natural para asignar una tarea a 1 o más colaboradores.
 * Ej: "Asignar tarea a Raul y Corina revisar arqueo de Miraflores mañana 10am urgente"
 */
function parseMultiUserTaskInput(rawText = '', candidates = [], referenceNowSv = null) {
    const raw = String(rawText || '').trim();
    const { targetDate, dateExplicit, timeHHMM, timeExplicit } = extractDateAndTimeFromSpanish(raw, referenceNowSv);
    const prioridad = inferPriority(raw);
    const categoria = inferTaskCategory(raw, 'Operaciones');

    // Quitar prefijo de comando, verbo introductorio y sustantivo de tarea
    const remainder = raw
        .replace(/^\/?(?:asignar(?:_?tarea)?|nueva_?tarea|crear_?tarea)\s*/i, '')
        .replace(/^(?:por\s+favor\s+)?(?:asigna(?:le|les|me)?|asignar|crea(?:r)?|manda(?:le|r)?|pon(?:le|er)?)\s+/i, '')
        .replace(/^(?:una\s+|la\s+|estas?\s+)?(?:nueva\s+)?(?:tarea|tareas|actividad|actividades)\s+/i, '')
        .trim();

    let assignees = [];
    let bodyText = remainder;

    // Caso A: Separador explícito con ":" después de los destinatarios
    const colonMatch = remainder.match(/^(?:(?:a|para)\s+)?([^:\n]{2,140}):\s*(.+)$/i);
    if (colonMatch) {
        const res = splitAndMatchCandidates(colonMatch[1], candidates);
        if (res.matched.length > 0 && res.unmatchedCount === 0) {
            assignees = res.matched;
            bodyText = colonMatch[2].trim();
        }
    }

    // Caso B: Análisis token por token (con o sin preposición "a"/"para" previa)
    if (assignees.length === 0) {
        const afterPreposition = remainder.replace(/^(?:a|para)\s+/i, '').trim();
        const words = afterPreposition.split(/\s+/);
        const picked = [];
        const seen = new Set();
        let idx = 0;

        while (idx < words.length) {
            const rawWord = words[idx];
            const cleanWord = rawWord.replace(/[,:;]+$/, '');
            const normWord = normalizeText(cleanWord);

            // Conectores permitidos entre nombres siempre que siga otro nombre válido
            if (['y', 'e', 'con'].includes(normWord) && idx + 1 < words.length) {
                const nextClean = words[idx + 1].replace(/[,:;]+$/, '');
                if (matchSingleCandidateSegment(nextClean, candidates)) {
                    idx += 1;
                    continue;
                }
            }

            // Intentar coincidencia de 2 palabras (nombre + apellido) primero
            if (idx + 1 < words.length) {
                const twoWords = `${cleanWord} ${words[idx + 1].replace(/[,:;]+$/, '')}`;
                const twoNorm = normalizeText(twoWords);
                const fullMatch = candidates.find(c => normalizeText(c.nombre) === twoNorm);
                if (fullMatch) {
                    if (!seen.has(fullMatch.key)) {
                        seen.add(fullMatch.key);
                        picked.push(fullMatch);
                    }
                    idx += 2;
                    continue;
                }
            }

            const oneMatch = matchSingleCandidateSegment(cleanWord, candidates);
            if (oneMatch) {
                if (!seen.has(oneMatch.key)) {
                    seen.add(oneMatch.key);
                    picked.push(oneMatch);
                }
                idx += 1;
                if (rawWord.endsWith(':')) break;
                continue;
            }
            break;
        }

        if (picked.length > 0) {
            assignees = picked;
            bodyText = words.slice(idx).join(' ').trim();
        }
    }

    const titulo = cleanExtractedTitle(bodyText);

    return {
        assignees,
        titulo,
        descripcion: raw,
        fecha_vencimiento: targetDate,
        hora_limite: timeHHMM || '17:00',
        dateExplicit,
        timeExplicit,
        prioridad,
        categoria,
        isComplete: assignees.length > 0 && titulo.length >= 3
    };
}

/**
 * Parsea un comando/frase para agendar un evento, reunión o recordatorio en MiBot
 */
function parseScheduleEventInput(rawText = '', candidates = [], selfTgUserId = null, referenceNowSv = null) {
    const raw = String(rawText || '').trim();
    const norm = normalizeText(raw);
    const { targetDate, dateExplicit, timeHHMM, timeExplicit, isRelativeTime } = extractDateAndTimeFromSpanish(raw, referenceNowSv);

    let tipo = 'REUNION';
    if (/\b(reunion|reuniones|junta|llamada|cita|comite|sesion)\b/i.test(norm)) {
        tipo = 'REUNION';
    } else if (/\b(validar|validacion|aprobar|revisar|verificar)\b/i.test(norm) && !/\b(reunion|junta)\b/i.test(norm)) {
        tipo = 'VALIDACION';
    } else if (/\b(pagar|pago|abono|abonar|factura|control de pagos)\b/i.test(norm) && !/\b(reunion|junta)\b/i.test(norm)) {
        tipo = 'RECORDATORIO_PAGO';
    } else if (/^\/?recordatorio|recuerdame|avisame|no\s+me\s+dejes\s+olvidar/i.test(norm)) {
        tipo = 'TAREA';
    }

    let frecuencia = 'UNA_VEZ';
    if (/\b(todos\s+los\s+dias|diario|diariamente|cada\s+dia)\b/i.test(norm)) {
        frecuencia = 'DIARIO';
    } else if (/\b(cada\s+semana|semanal|semanalmente|todos\s+los\s+(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo))\b/i.test(norm)) {
        frecuencia = 'SEMANAL';
    }

    // Buscar participantes mencionados después de "con" o "para"
    const participants = [];
    const seen = new Set();
    let matchedWithClause = null;
    const withMatch = raw.match(/\b(?:con|para)\s+([a-záéíóúñÁÉÍÓÚÑ\s,@]+?)(?=\s+(?:hoy|mañana|manana|pasado|el|este|pr[oó]ximo|a\s+las?|para|sobre|de|en\s+\d|en\s+media|al\s+mediod[ií]a|:)|\s*$)/i);
    if (withMatch) {
        const res = splitAndMatchCandidates(withMatch[1], candidates);
        for (const c of res.matched) {
            if (c.telegram_usuario_id && !seen.has(c.telegram_usuario_id)) {
                seen.add(c.telegram_usuario_id);
                participants.push(c);
            }
        }
        if (res.matched.length > 0 && res.unmatchedCount === 0) {
            matchedWithClause = withMatch[0];
        }
    }

    // Siempre incluir al usuario creador en recordatorios personales o reuniones si no especificó otros
    if (selfTgUserId) {
        const selfCand = candidates.find(c => Number(c.telegram_usuario_id) === Number(selfTgUserId));
        if (selfCand && (participants.length === 0 || /\b(recuerdame|recordarme|avisame|avisarme|reunion|junta|cita|llamada|ponme|anotame|apuntame|tengo|no\s+me\s+dejes\s+olvidar)\b/i.test(norm))) {
            if (!seen.has(selfCand.telegram_usuario_id)) {
                seen.add(selfCand.telegram_usuario_id);
                participants.unshift(selfCand);
            }
        }
    }

    // Limpiar título preservando "Reunión <Entidad>" (ej. "Reunión Bancovi") y "Reunión con Bancovi" si no era colaborador
    let body = raw
        .replace(/^\/(?:agendar|reunion|recordatorio|evento)\s*/i, '')
        .replace(/^(?:agendar|recordatorio|evento)\s+/i, '')
        .replace(/^(?:recuerdame|recuérdame|recordarme|av[ií]same|avisarme|agenda(?:r|me)?|programa(?:r|me)?|p[oó]nme|an[oó]tame|ap[uú]ntame|anota(?:r)?|apunta(?:r)?|no\s+me\s+dejes\s+olvidar|tengo|tendr[eé])\s*(?:que\s+|de\s+)?/i, '')
        .replace(/^(?:una?\s+|un\s+|el\s+|la\s+)?(?:evento|recordatorio|aviso)\s+(?:de\s+|para\s+|sobre\s+)?/i, '')
        .replace(/^(?:una?\s+|un\s+)(?=(?:reuni[oó]n|junta|cita|llamada)\b)/i, '')
        .trim();

    if (matchedWithClause) {
        body = body
            .replace(matchedWithClause, ' ')
            .replace(/^(?:una?\s+|un\s+)?(?:reuni[oó]n|junta|cita|llamada)\s+(?=(?:sobre|de|para|hoy|mañana|manana|pasado|el|este|pr[oó]ximo|a\s+las?|en\s+\d|en\s+media|al\s+mediod[ií]a|\d))/i, '')
            .trim();
    } else {
        body = body
            .replace(/^(?:una?\s+|un\s+)?(?:reuni[oó]n|junta|cita|llamada)\s+(?=(?:sobre|para|hoy|mañana|manana|pasado|el|este|pr[oó]ximo|a\s+las?|en\s+\d|en\s+media|al\s+mediod[ií]a|\d))/i, '')
            .trim();
    }

    body = cleanExtractedTitle(body);
    if (body && body.length > 1) {
        body = body.charAt(0).toUpperCase() + body.slice(1);
    }

    const programadoPara = `${targetDate} ${timeHHMM || '08:00'}:00`;

    return {
        tipo,
        titulo: body,
        frecuencia,
        programado_para: programadoPara,
        targetDate,
        hora: timeHHMM || '08:00',
        dateExplicit,
        timeExplicit,
        isRelativeTime,
        participants,
        isComplete: body.length >= 3 && participants.length > 0
    };
}

module.exports = {
    PRIORIDAD_META,
    WEEKDAY_INDEX,
    NAME_STOP_TOKENS,
    formatShortDM,
    format12HourTime,
    resolveSpanishHour24,
    resolveBareDayOfMonth,
    extractDateAndTimeFromSpanish,
    parseNaturalScheduleWithGemini,
    buildCandidateSearchTokens,
    matchSingleCandidateSegment,
    splitAndMatchCandidates,
    cleanExtractedTitle,
    inferTaskCategory,
    inferPriority,
    parseMultiUserTaskInput,
    parseScheduleEventInput
};
