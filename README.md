# Asistencia empaque San Juan: cómo instalarla

Son 3 piezas: una **hoja de Google** (ahí ves los registros), un **servidor gratuito en Apps Script** (recibe las marcas) y la **página** que abren los trabajadores en su celular.

## 1. Hoja de Google + servidor (10 minutos, desde una computadora)

1. Entra a sheets.new y ponle de nombre "Asistencia San Juan".
2. Menú **Extensiones > Apps Script**. Borra lo que aparece y pega todo el contenido de `Code.gs`. Guarda (ícono de disco).
3. En **Configuración del proyecto** (engrane, a la izquierda) pon la zona horaria correcta (por ejemplo *(GMT-07:00) Hermosillo*).
4. Arriba, en la lista de funciones elige `configurar` y pulsa **Ejecutar**. Google pedirá permisos: *Revisar permisos > tu cuenta > Configuración avanzada > Ir a… (no seguro) > Permitir*. Es tu propio script.
5. Vuelve a la hoja: ya tiene las pestañas **Config**, **Trabajadores** y **Marcas**.
   - En **Config** pega la latitud y longitud del empaque (en Google Maps, mantén presionado el punto del empaque y copia los números).
   - En **Trabajadores** cambia los de prueba por tu gente: ID (T001, T002…), Nombre, PIN de 4 dígitos, Activo = SI. Para dar de baja pon NO.
6. En Apps Script: **Implementar > Nueva implementación > tipo: Aplicación web**.
   - Ejecutar como: **Yo**. Quién tiene acceso: **Cualquier usuario**.
   - Pulsa Implementar y **copia la URL** que termina en `/exec`.

## 2. La página

Pega esa URL en `index.html`, en la línea `SCRIPT_URL = '…'`, y publica la página en una dirección web (GitHub Pages o Netlify, gratis). Claude puede hacer este paso por ti.

## 3. Etiqueta NFC y QR

Con la dirección de la página (por ejemplo `https://…/`) y el **codigo** de la pestaña Config:

- Enlace para NFC: `https://…/?v=nfc&c=CODIGO`
- Enlace para QR: `https://…/?v=qr&c=CODIGO`

Graba el enlace NFC en una etiqueta NTAG213/215 con la app gratuita **NFC Tools** (Escribir > Agregar registro > URL). Haz el QR con cualquier generador e imprímelo junto a la etiqueta.

## Cómo marca un trabajador

Toca la etiqueta con su celular (o escanea el QR) > se abre la página > elige su nombre la primera vez (el teléfono lo recuerda) > PIN > ENTRADA o SALIDA.

## Qué ves tú en la hoja

- **Marcas**: fecha, hora, nombre, tipo y **Verificación**: `NFC`, `QR`, `GPS`, `NFC + GPS`, `Fuera del empaque` (tenía GPS pero estaba lejos) o `Sin verificar`. También la distancia en metros y un ID del teléfono (si un mismo ID marca por varias personas, es señal de que alguien marca por otro).
- Menú **Asistencia > Calcular horas** crea la pestaña **Horas** con entrada, salida y horas por persona y día.
- Para exportar: **Archivo > Descargar > Excel**.

## Para que no se presten el PIN ni el teléfono

- La **primera vez** que un trabajador marca, su teléfono queda registrado en la columna **Teléfono** de la pestaña Trabajadores.
- Después, si alguien intenta marcar por él desde **otro teléfono**, la marca se rechaza. Y un teléfono ya registrado a una persona no puede marcar por otra.
- Si alguien cambia de celular, borra el navegador o usa otro navegador, **borra su celda de Teléfono** y el siguiente registro fija el nuevo.
- Si prefieres no bloquear y solo marcarlo, en Config pon `bloquear_otro_telefono` = NO: la marca entra con la alerta "Otro teléfono" en Verificación.
- Ojo: esto evita que se presten el PIN, pero no que uno le preste su propio celular a otro para que marque por él. Para eso sirve el GPS (que el teléfono esté en el empaque) y, si quieres, una selfie al marcar.

## Si cambias el código de Apps Script

Implementar > Gestionar implementaciones > editar (lápiz) > Versión: *Nueva versión* > Implementar. Así la URL no cambia.
