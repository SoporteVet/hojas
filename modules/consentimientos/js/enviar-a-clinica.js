/**
 * Envía el consentimiento firmado al sistema de la clínica en lugar de descargar el PDF.
 *
 * Escribe en la Realtime Database del sistema con un solo PATCH multi-ruta:
 *   consentimientos_firmados/{id}      metadatos (tipo, mascota, propietario, ...)
 *   consentimientos_firmados_pdf/{id}  'data:application/pdf;base64,...'
 * El id se crea una vez por carga de página, así que reintentar reescribe el mismo registro.
 *
 * Las páginas llaman:
 *   validarEnvioAClinica()  al inicio de generatePDF; false si falta la mascota o la firma.
 *   enviarAClinica(pdf, { tipo, titulo, archivo })  en lugar de pdf.save(archivo).
 *     Maneja su propio estado del botón, el error y la confirmación; nunca lanza.
 */
(function () {
    'use strict';

    const DB_URL = ['localhost', '127.0.0.1', ''].includes(location.hostname)
        ? 'http://127.0.0.1:9000/.json?ns=consulta-7ece8-default-rtdb'
        : 'https://consulta-7ece8-default-rtdb.firebaseio.com/.json';

    const PET_IDS = ['petName', 'declPet', 'obsPetName'];
    const OWNER_IDS = ['ownerName', 'declOwner', 'obsOwnerName'];
    const CEDULA_IDS = ['ownerId', 'ownerCedula'];
    const PHONE_IDS = ['ownerPhone'];

    const ENVIO_ID = Date.now().toString(36) + '-' + sufijoAleatorio(8);

    function sufijoAleatorio(n) {
        const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
        return Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => chars[b % chars.length]).join('');
    }

    function campo(ids) {
        for (const id of ids) {
            const el = document.getElementById(id);
            if (el && el.value && el.value.trim()) return el.value.trim();
        }
        return '';
    }

    // Misma regla que autorizacion-retiro-tercero.js: el primer canvas de firma con id.
    function firmaPrincipal() {
        const canvas = Array.from(
            document.querySelectorAll('canvas.signature-pad, canvas[id$="SigPad"]')
        ).find((c) => c.id);
        return canvas && window.signaturePads ? window.signaturePads[canvas.id] : null;
    }

    function datosTercero() {
        const chk = document.getElementById('chkAutorizacionRetiroTercero');
        if (!chk || !chk.checked) return null;
        const accion = document.querySelector('input[name="autorizacionAccionTercero"]:checked');
        return {
            accion: accion ? accion.value : '',
            nombre: campo(['terceroNombre']),
            cedula: campo(['terceroCedula']),
            telefono: campo(['terceroTelefono'])
        };
    }

    function boton() {
        return document.querySelector('.pdf-button');
    }

    function mostrarMensaje(texto) {
        let msg = document.getElementById('envioClinicaMensaje');
        if (!msg) {
            msg = document.createElement('p');
            msg.id = 'envioClinicaMensaje';
            msg.className = 'envio-clinica-mensaje';
            msg.setAttribute('role', 'alert');
            boton().insertAdjacentElement('afterend', msg);
        }
        msg.textContent = texto;
        msg.hidden = !texto;
        if (texto) msg.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    function mostrarConfirmacion(mascota, descargar) {
        const vista = document.createElement('main');
        vista.className = 'envio-clinica-confirmacion';
        vista.innerHTML = `
            <img src="logo.jpg" alt="Veterinaria San Martín de Porres" class="envio-clinica-confirmacion__logo">
            <span class="envio-clinica-confirmacion__icono" aria-hidden="true">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
            </span>
            <h1 tabindex="-1">Consentimiento enviado</h1>
            <p>La clínica recibió el consentimiento de <strong></strong>.</p>
            <div class="envio-clinica-confirmacion__acciones">
                <button class="pdf-button">Descargar una copia</button>
                <a href="./" class="envio-clinica-confirmacion__volver">Volver a los formularios</a>
            </div>
        `;
        vista.querySelector('strong').textContent = mascota;
        vista.querySelector('button').addEventListener('click', descargar);
        document.body.replaceChildren(vista);
        window.scrollTo(0, 0);
        vista.querySelector('h1').focus();
    }

    window.validarEnvioAClinica = function () {
        let error = '';
        if (!campo(PET_IDS)) {
            error = 'Escriba el nombre de la mascota.';
        } else {
            const pad = firmaPrincipal();
            if (!pad || pad.isEmpty()) error = 'Falta la firma del propietario.';
        }
        mostrarMensaje(error);
        return !error;
    };

    window.enviarAClinica = async function (pdf, { tipo, titulo, archivo }) {
        const btn = boton();
        const etiqueta = btn.textContent;
        btn.disabled = true;
        btn.textContent = 'Enviando…';
        mostrarMensaje('');

        const mascota = campo(PET_IDS);
        try {
            const registro = {
                tipo,
                titulo,
                mascota,
                propietario: campo(OWNER_IDS),
                cedula: campo(CEDULA_IDS),
                telefono: campo(PHONE_IDS),
                archivo,
                firmadoEn: { '.sv': 'timestamp' },
                estado: 'nuevo'
            };
            const tercero = datosTercero();
            if (tercero) registro.tercero = tercero;

            const res = await fetch(DB_URL, {
                method: 'PATCH',
                body: JSON.stringify({
                    ['consentimientos_firmados/' + ENVIO_ID]: registro,
                    ['consentimientos_firmados_pdf/' + ENVIO_ID]:
                        'data:application/pdf;base64,' + btoa(pdf.output())
                })
            });
            if (!res.ok) throw new Error('HTTP ' + res.status);
        } catch (err) {
            console.error('No se pudo enviar el consentimiento:', err);
            btn.disabled = false;
            btn.textContent = etiqueta;
            mostrarMensaje('No se pudo enviar. Revise su conexión a internet e intente de nuevo.');
            return;
        }
        mostrarConfirmacion(mascota, () => pdf.save(archivo));
    };
})();
