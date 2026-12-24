// Agrega un elemento HTML al PDF completo, sin cortarlo ni encogerlo.
// Captura el alto total del elemento y, si no cabe en una hoja A4, lo parte en varias hojas.
// Empieza en la hoja actual de pdf: el llamador decide cuándo agregar una hoja nueva.
(function () {
    const ALTO_A4_MM = 297;
    const MARGEN_MM = 10;
    const ALTO_UTIL_MM = ALTO_A4_MM - MARGEN_MM * 2;

    window.agregarElementoAPdf = async function (pdf, elemento, opciones) {
        const o = opciones || {};
        const anchoMm = o.anchoMm || 190;
        const ancho = elemento.scrollWidth;
        const alto = elemento.scrollHeight;

        // windowWidth/windowHeight evitan que html2canvas corte lo que queda fuera de la ventana
        const canvas = await html2canvas(elemento, Object.assign({
            scale: o.scale || 1.5,
            useCORS: true,
            logging: false,
            backgroundColor: '#ffffff',
            width: ancho,
            height: alto,
            scrollX: 0,
            scrollY: 0,
            windowWidth: ancho,
            windowHeight: alto
        }, o.captura || {}));

        const pxPorMm = canvas.width / anchoMm;
        const altoPaginaPx = Math.floor(ALTO_UTIL_MM * pxPorMm);
        const altoTotalMm = canvas.height / pxPorMm;
        const xMm = (pdf.internal.pageSize.getWidth() - anchoMm) / 2;
        let yMm = MARGEN_MM;
        if (o.centrar && altoTotalMm < ALTO_UTIL_MM) {
            yMm = (ALTO_A4_MM - altoTotalMm) / 2;
        }

        // Cortes preferidos: inicio de cada bloque hijo, para no partir una línea de texto
        const escala = canvas.width / ancho;
        const tope = elemento.getBoundingClientRect().top;
        const cortes = Array.from(elemento.children)
            .map(el => Math.round((el.getBoundingClientRect().top - tope) * escala))
            .filter(y => y > 0 && y < canvas.height)
            .sort((a, b) => a - b);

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
