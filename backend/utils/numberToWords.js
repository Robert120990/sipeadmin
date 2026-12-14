const UNIDADES = ['', 'UNO ', 'DOS ', 'TRES ', 'CUATRO ', 'CINCO ', 'SEIS ', 'SIETE ', 'OCHO ', 'NUEVE ', 'DIEZ ', 'ONCE ', 'DOCE ', 'TRECE ', 'CATORCE ', 'QUINCE ', 'DIECISÉIS ', 'DIECISIETE ', 'DIECIOCHO ', 'DIECINUEVE ', 'VEINTE '];
const VEINTIS = ['VEINTE ', 'VEINTIUNO ', 'VEINTIDÓS ', 'VEINTITRÉS ', 'VEINTICUATRO ', 'VEINTICINCO ', 'VEINTISÉIS ', 'VEINTISIETE ', 'VEINTIOCHO ', 'VEINTINUEVE '];
const DECENAS = ['', 'DIEZ ', 'VEINTE ', 'TREINTA ', 'CUARENTA ', 'CINCUENTA ', 'SESENTA ', 'SETENTA ', 'OCHENTA ', 'NOVENTA '];
const CENTENAS = ['', 'CIENTO ', 'DOSCIENTOS ', 'TRESCIENTOS ', 'CUATROCIENTOS ', 'QUINIENTOS ', 'SEISCIENTOS ', 'SETECIENTOS ', 'OCHOCIENTOS ', 'NOVECIENTOS '];

const toWords = (n, apocopate = false) => {
    if (n === 0) return 'CERO ';
    let num = n;
    let words = '';

    if (num >= 1000000) {
        const millones = Math.floor(num / 1000000);
        words += (millones === 1 ? 'UN MILLÓN ' : toWords(millones, true) + 'MILLONES ');
        num %= 1000000;
    }
    if (num >= 1000) {
        const miles = Math.floor(num / 1000);
        words += (miles === 1 ? 'MIL ' : toWords(miles, true) + 'MIL ');
        num %= 1000;
    }
    if (num >= 100) {
        const centena = Math.floor(num / 100);
        if (centena === 1 && num % 100 === 0) {
            words += 'CIEN ';
        } else {
            words += CENTENAS[centena];
        }
        num %= 100;
    }
    if (num >= 30) {
        const decena = Math.floor(num / 10);
        words += DECENAS[decena];
        num %= 10;
        if (num > 0) words += 'Y ';
    } else if (num >= 20) {
        const u = num % 10;
        words += (u === 1 && apocopate) ? 'VEINTIÚN ' : VEINTIS[u];
        num = 0;
    } else if (num >= 10) {
        words += UNIDADES[num];
        num = 0;
    }
    if (num > 0) {
        words += (num === 1 && apocopate) ? 'UN ' : UNIDADES[num];
    }

    return words;
};

/**
 * Convierte un número a letras en formato oficial para recibos de planilla.
 * Ej: 1250.75 -> "MIL DOSCIENTOS CINCUENTA DÓLARES CON 75/100 USD"
 */
function numberToWords(monto) {
    const valor = parseFloat(monto);
    if (isNaN(valor)) return '';

    const totalCents = Math.round(Math.abs(valor) * 100);
    const entero = Math.floor(totalCents / 100);
    const decimales = totalCents % 100;

    const parteEntera = toWords(entero).trim();
    const parteDecimal = `${String(decimales).padStart(2, '0')}/100`;

    return `${parteEntera} DÓLARES CON ${parteDecimal} USD`.trim();
}

module.exports = { numberToWords, toWords };
