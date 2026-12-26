// Agrega un elemento HTML al PDF completo, sin cortarlo ni encogerlo.
// Captura el elemento con el diseño de PC (también desde un celular) y, si no cabe en una
// hoja A4, lo parte en varias hojas.
// Empieza en la hoja actual de pdf: el llamador decide cuándo agregar una hoja nueva.
(function () {
    const ALTO_A4_MM = 297;
    const MARGEN_MM = 10;
    const ALTO_UTIL_MM = ALTO_A4_MM - MARGEN_MM * 2;

    // Ancho de la ventana en la que html2canvas dibuja la copia. Debe superar el max-width de
    // .container (820px) más el padding del body, y el @media de 640px del diseño de celular.
    const ANCHO_VENTANA_PC = 1024;

    const INDIVISIBLES = 'h1, h2, h3, p, li, label, input, textarea, img, canvas, .header, .form-row, .checkbox-section, .signature-area';

    // La firma se dibujó con el ancho de la pantalla real; se centra en su caja sin estirarla.
    function conservarProporcionFirmas(clon, medidas) {
        clon.querySelectorAll('canvas').forEach((canvas, i) => {
            const m = medidas[i];
            if (!m || !m.ancho || !m.alto) return;
            const escala = Math.min(canvas.clientWidth / m.ancho, canvas.clientHeight / m.alto);
            const ladoX = (canvas.clientWidth - m.ancho * escala) / 2;
            const ladoY = (canvas.clientHeight - m.alto * escala) / 2;
            canvas.style.padding = `${ladoY}px ${ladoX}px`;
        });
    }

    // Alturas, en px de la copia, donde se puede cambiar de hoja sin partir una línea, un campo
    // o la firma, y sin dejar un título solo al final de la hoja.
    function cortesSeguros(clon) {
        const tope = clon.getBoundingClientRect().top;
        const bloques = Array.from(clon.querySelectorAll('div, ' + INDIVISIBLES))
            .filter(el => el.matches(INDIVISIBLES) || !el.querySelector('div, ' + INDIVISIBLES))
            .map(el => {
                const r = el.getBoundingClientRect();
                return { arriba: r.top - tope, abajo: r.bottom - tope, esTitulo: el.matches('h2, h3') };
            })
            .filter(b => b.abajo > b.arriba);

        return bloques
            .map(b => b.arriba)
            .filter(y => y > 0 && !bloques.some(b => b.arriba < y - 1 && b.abajo > y + 1))
            .filter(y => {
                const anterior = bloques
                    .filter(b => b.abajo <= y + 1)
                    .reduce((a, b) => (!a || b.abajo > a.abajo ? b : a), null);
                return !anterior || !anterior.esTitulo;
            })
            .sort((a, b) => a - b);
    }

    window.agregarElementoAPdf = async function (pdf, elemento, opciones) {
        const o = opciones || {};
        const anchoMm = o.anchoMm || 190;
        const captura = o.captura || {};
        const medidasFirmas = Array.from(elemento.querySelectorAll('canvas'), c => ({
            ancho: c.clientWidth,
            alto: c.clientHeight
        }));
        let anchoClon = 0;
        let cortesClon = [];

        // Sin width/height: html2canvas mide la copia ya acomodada al ancho de PC. Medir aquí el
        // elemento de la pantalla recorta el final, porque el texto ocupa otro alto en la copia.
        const canvas = await html2canvas(elemento, Object.assign({
            scale: o.scale || 1.5,
            useCORS: true,
            logging: false,
            backgroundColor: '#ffffff',
            scrollX: 0,
            scrollY: 0,
            windowWidth: ANCHO_VENTANA_PC
        }, captura, {
            onclone: async function (doc, clon) {
                if (captura.onclone) await captura.onclone(doc, clon);
                // Los navegadores de celular agrandan el texto de las páginas anchas
                doc.documentElement.style.setProperty('-webkit-text-size-adjust', '100%');
                doc.documentElement.style.setProperty('text-size-adjust', '100%');
                doc.body.classList.add('pdf-generation');
                conservarProporcionFirmas(clon, medidasFirmas);
                if (clon.classList.contains('container')) {
                    clon.style.width = '748px';
                    clon.style.maxWidth = '748px';
                }
                anchoClon = clon.getBoundingClientRect().width;
                if (!anchoClon || anchoClon < 200) anchoClon = 748;
                cortesClon = cortesSeguros(clon);
            }
        }));

        const pxPorMm = canvas.width / anchoMm;
        const altoPaginaPx = Math.floor(ALTO_UTIL_MM * pxPorMm);
        const altoTotalMm = canvas.height / pxPorMm;
        const xMm = (pdf.internal.pageSize.getWidth() - anchoMm) / 2;
        let yMm = MARGEN_MM;
        if (o.centrar && altoTotalMm < ALTO_UTIL_MM) {
            yMm = (ALTO_A4_MM - altoTotalMm) / 2;
        }

        const escala = canvas.width / anchoClon;
        const cortes = cortesClon.map(y => Math.floor(y * escala)).filter(y => y < canvas.height);

        const calidad = o.calidad || 0.8;
        let inicio = 0;
        while (inicio < canvas.height) {
            let fin = Math.min(inicio + altoPaginaPx, canvas.height);
            if (fin < canvas.height) {
                const limiteInferior = inicio + altoPaginaPx * 0.5;
                const corte = cortes.filter(y => y > limiteInferior && y <= fin).pop();
                if (corte !== undefined) fin = corte;
            }
            const parte = document.createElement('canvas');
            parte.width = canvas.width;
            parte.height = fin - inicio;
            parte.getContext('2d').drawImage(canvas, 0, inicio, canvas.width, fin - inicio, 0, 0, canvas.width, fin - inicio);
            const alturaMm = (fin - inicio) / pxPorMm;
            pdf.addImage(parte.toDataURL('image/jpeg', calidad), 'JPEG', xMm, yMm, anchoMm, alturaMm);
            inicio = fin;
            if (inicio < canvas.height) pdf.addPage();
        }
    };
})();
