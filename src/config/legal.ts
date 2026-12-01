import type { Language } from './products';

export const legalDocuments = ['notice', 'terms', 'privacy'] as const;
export type LegalDocument = (typeof legalDocuments)[number];

const paths = {
  en: { notice: '/legal/notice/', terms: '/legal/terms/', privacy: '/legal/privacy/' },
  es: { notice: '/es/legal/aviso-legal/', terms: '/es/legal/condiciones-de-venta/', privacy: '/es/legal/privacidad/' },
} as const;

export function legalPath(language: Language, document: LegalDocument) {
  return paths[language][document];
}

export function legalSlug(language: Language, document: LegalDocument) {
  return legalPath(language, document).split('/').at(-2)!;
}

type Operator = { name: string; address: string; email: string; registration?: string };

const operator: Record<Language, Operator> = {
  en: { name: 'Guisselle Marie Quiroga De Croz', address: 'Carrer Gran de Gràcia 78, 1º, 08012 Barcelona, Spain', email: 'reservas@gymclass.cc' },
  es: { name: 'Guisselle Marie Quiroga De Croz', address: 'Carrer Gran de Gràcia 78, 1º, 08012 Barcelona, España', email: 'reservas@gymclass.cc' },
};
const en = operator.en;
const es = operator.es;
const privacy = { label: 'info@gymclass.cc', href: 'mailto:info@gymclass.cc' };
const academy = { label: 'Circle Academy', href: 'https://circleacademy.es/' };
const aepd = { label: 'AEPD', href: 'https://www.aepd.es/' };
const pickup = 'Circle Academy, Carrer de Ferrer de Blanes, 5, Gràcia, 08012 Barcelona';

type Section = { heading: string; paragraphs: string[]; link?: { label: string; href: string } };
type LegalPage = { title: string; description: string; sections: Section[] };

export const legalCopy: Record<Language, Record<LegalDocument, LegalPage>> = {
  en: {
    notice: {
      title: 'Legal notice',
      description: 'Who operates the BJJ Keychain storefront and how to contact us.',
      sections: [
        { heading: 'Website operator and seller', paragraphs: [
          `BJJ Keychain (keychain.gymclass.cc) is operated by ${en.name}.${en.registration ? ` Identification: ${en.registration}.` : ''} Address: ${en.address}. Contact: ${en.email}.`,
        ] },
        { heading: 'Buying from this website', paragraphs: [
          'The terms of sale explain how orders, delivery, withdrawal and guarantees work. The privacy notice explains how we handle your personal data.',
        ] },
      ],
    },
    terms: {
      title: 'Terms of sale',
      description: 'How orders, delivery, withdrawal and guarantees work at BJJ Keychain.',
      sections: [
        { heading: 'Seller and prices', paragraphs: [
          `The seller is ${en.name}, address: ${en.address}. Contact: ${en.email}.`,
          'Prices are in euros. The reservation form shows the estimated total before you submit it, including shipping when selected.',
        ] },
        { heading: 'Reservations', paragraphs: [
          'Submitting the form requests a reservation. The site does not accept payment, collect card details or charge you. We will contact you to confirm availability and agree on delivery and payment separately.',
        ] },
        { heading: 'Pickup and delivery', paragraphs: [
          `Free pickup is available at ${pickup}. We will arrange pickup with you.`,
          'Postal delivery is available only in mainland Spain. We do not ship to the Balearic Islands, Canary Islands, Ceuta or Melilla. The form shows the shipping fee before you submit your reservation.',
          'For postal orders, we deliver no later than 30 calendar days after acceptance unless we agree otherwise with you.',
        ], link: academy },
        { heading: 'Right of withdrawal', paragraphs: [
          `If you are a consumer, you may withdraw without giving a reason within 14 calendar days of receiving the goods. To withdraw, email ${en.email} or send a clear statement to our contact address before the deadline. You can use the form below, but it is not required.`,
          'Contact us for return instructions. Send the goods back within 14 calendar days of notifying us. You pay the direct cost of return shipping.',
          'We refund payments received, including the cost of standard outbound delivery where applicable, within 14 calendar days of being notified, using the original payment method and without a refund fee. We may withhold the refund until we receive the goods or you provide proof that you sent them back, whichever comes first.',
          'We do not offer voluntary returns outside the statutory withdrawal period. This does not limit your rights if the goods are faulty or not as described.',
        ] },
        { heading: 'Model withdrawal form', paragraphs: [
          'Complete and send this form only if you wish to withdraw from the contract.',
          `To: ${en.name}, ${en.address}, ${en.email}
I/We (*) hereby give notice that I/we (*) withdraw from my/our (*) contract of sale of the following goods (*):
Ordered on (*) / received on (*):
Name of consumer(s):
Address of consumer(s):
Signature of consumer(s) (only if submitted on paper):
Date:
(*) Delete as appropriate.`,
        ] },
        { heading: 'Legal guarantee', paragraphs: [
          'For consumer purchases subject to Spanish law, goods have a three-year legal guarantee from delivery for lack of conformity. If an item is faulty or not as described, contact us. Your remedies under applicable law may include repair, replacement, a price reduction or a refund.',
        ] },
      ],
    },
    privacy: {
      title: 'Privacy',
      description: 'What data we use to run the storefront and fulfil orders, and how to exercise your rights.',
      sections: [
        { heading: 'Data controller', paragraphs: [
          `${en.name} is the controller. Its contact address is ${en.address}. Use the email below for privacy and data rights requests.`,
        ], link: privacy },
        { heading: 'Data and why we use it', paragraphs: [
          'When you request a reservation, we collect your name, email, phone, shipping address if applicable, selected items and any notes you leave. We use them to review the reservation, contact you, and arrange delivery or pickup. The legal basis is taking steps at your request and, if you later buy, performing the sales contract. We also keep records where the law requires it. The form does not ask for payment details.',
        ] },
        { heading: 'Service providers and international transfers', paragraphs: [
          'Cloudflare hosts the site, stores reservations and provides the Turnstile automated-abuse check. The transactional email provider receives your email address to send the verification link. For shipped orders, we share the delivery details needed by the postal service.',
          'Where GDPR transfer rules apply to service providers, transfers are subject to applicable safeguards. You can contact us for information about those safeguards.',
        ] },
        { heading: 'Storefront analytics', paragraphs: [
          'When analytics is enabled, OpenPanel acts as our analytics processor. We use aggregate reports on page views, product details opened, cart additions and reservation form openings to understand and improve the shop. Our legal basis is our legitimate interest in measuring and improving the storefront.',
          'Events may include the page path without query parameters, site language, product selections and quantities. OpenPanel may process technical request data, such as IP address and browser information, to provide analytics. We do not send your contact details, delivery address or notes to OpenPanel. Analytics does not set cookies or use browser storage.',
        ] },
        { heading: 'Retention', paragraphs: [
          'We keep order data for as long as needed to handle the order and for the periods required by applicable commercial and recordkeeping law.',
        ] },
        { heading: 'Your rights', paragraphs: [
          'Depending on the circumstances, you can ask for access, rectification, erasure, restriction, portability or object to processing. Contact us at the privacy email above. You can also lodge a complaint with the Spanish Data Protection Agency (AEPD).',
        ], link: aepd },
        { heading: 'Cookies', paragraphs: [
          'The public storefront does not set cookies. It uses your browser’s session storage to remember your cart in the current tab. The private administration area uses a necessary login cookie.',
        ] },
      ],
    },
  },
  es: {
    notice: {
      title: 'Aviso legal',
      description: 'Quién gestiona la tienda BJJ Keychain y cómo contactar con nosotros.',
      sections: [
        { heading: 'Titular del sitio web y vendedor', paragraphs: [
          `El titular de BJJ Keychain (keychain.gymclass.cc) es ${es.name}.${es.registration ? ` Identificación: ${es.registration}.` : ''} Domicilio: ${es.address}. Contacto: ${es.email}.`,
        ] },
        { heading: 'Compras en este sitio web', paragraphs: [
          'Las condiciones de venta explican cómo funcionan los pedidos, la entrega, el desistimiento y la garantía. El aviso de privacidad explica cómo tratamos tus datos personales.',
        ] },
      ],
    },
    terms: {
      title: 'Condiciones de venta',
      description: 'Cómo funcionan los pedidos, la entrega, el desistimiento y la garantía en BJJ Keychain.',
      sections: [
        { heading: 'Vendedor y precios', paragraphs: [
          `El vendedor es ${es.name}. Domicilio: ${es.address}. Contacto: ${es.email}.`,
          'Los precios se muestran en euros. Antes de enviar la reserva, el formulario muestra el total estimado, incluidos los gastos de envío si se elige esa opción.',
        ] },
        { heading: 'Reservas', paragraphs: [
          'Al enviar el formulario solicitas una reserva. La web no acepta pagos, no recoge datos de tarjeta ni realiza cobros. Nos pondremos en contacto contigo para confirmar la disponibilidad y acordar la entrega y el pago por separado.',
        ] },
        { heading: 'Recogida y entrega', paragraphs: [
          `Puedes recoger tu pedido gratis en ${pickup}. Acordaremos contigo la recogida.`,
          'El envío postal solo está disponible en España peninsular. No enviamos a Baleares, Canarias, Ceuta o Melilla. El formulario muestra el coste de envío antes de enviar la reserva.',
          'Los pedidos con envío se entregan como máximo en 30 días naturales desde su aceptación, salvo que acordemos otro plazo contigo.',
        ], link: academy },
        { heading: 'Derecho de desistimiento', paragraphs: [
          `Si eres consumidor, puedes desistir sin indicar el motivo en un plazo de 14 días naturales desde la recepción de los bienes. Para desistir, escribe a ${es.email} o envía una declaración inequívoca a nuestro domicilio de contacto antes de que venza el plazo. Puedes usar el formulario de abajo, pero no es obligatorio.`,
          'Ponte en contacto con nosotros para recibir las instrucciones de devolución. Envía los bienes de vuelta en los 14 días naturales siguientes a la comunicación del desistimiento. Tú asumes el coste directo de la devolución.',
          'Reembolsaremos los pagos recibidos, incluido el coste de la entrega ordinaria cuando corresponda, en los 14 días naturales siguientes a recibir tu comunicación, por el mismo medio de pago y sin gastos. Podemos retener el reembolso hasta recibir los bienes o hasta que presentes una prueba de su devolución, lo que ocurra primero.',
          'No ofrecemos devoluciones voluntarias fuera del plazo legal de desistimiento. Esto no limita tus derechos si los bienes son defectuosos o no se ajustan a lo anunciado.',
        ] },
        { heading: 'Modelo de formulario de desistimiento', paragraphs: [
          'Cumplimenta y envía este formulario solo si deseas desistir del contrato.',
          `A la atención de: ${es.name}, ${es.address}, ${es.email}
Por la presente le comunico/comunicamos (*) que desisto de mi/desistimos de nuestro (*) contrato de venta del siguiente bien (*):
Pedido el (*) / recibido el (*):
Nombre del consumidor y usuario o de los consumidores y usuarios:
Domicilio del consumidor y usuario o de los consumidores y usuarios:
Firma del consumidor y usuario o de los consumidores y usuarios (solo si se presenta en papel):
Fecha:
(*) Táchese lo que no proceda.`,
        ] },
        { heading: 'Garantía legal', paragraphs: [
          'En las compras de consumo sujetas a la legislación española, los bienes tienen una garantía legal de tres años desde la entrega por falta de conformidad. Si un artículo es defectuoso o no se ajusta a lo anunciado, ponte en contacto con nosotros. Según la ley aplicable, las soluciones pueden incluir la reparación, la sustitución, una reducción del precio o un reembolso.',
        ] },
      ],
    },
    privacy: {
      title: 'Privacidad',
      description: 'Qué datos usamos para gestionar la tienda y los pedidos, y cómo ejercer tus derechos.',
      sections: [
        { heading: 'Responsable del tratamiento', paragraphs: [
          `El responsable del tratamiento es ${es.name}. Su domicilio de contacto es ${es.address}. Utiliza el correo de abajo para consultas de privacidad y solicitudes de ejercicio de derechos.`,
        ], link: privacy },
        { heading: 'Qué datos usamos y para qué', paragraphs: [
          'Al solicitar una reserva, recogemos tu nombre, correo, teléfono, dirección si eliges envío, los artículos elegidos y las notas que dejes. Usamos estos datos para revisar la reserva, contactar contigo y organizar la entrega o recogida. La base jurídica son las medidas precontractuales solicitadas y, si después compras, la ejecución del contrato. También conservamos registros cuando exista una obligación legal. El formulario no pide datos de pago.',
        ] },
        { heading: 'Proveedores y transferencias internacionales', paragraphs: [
          'Cloudflare aloja el sitio web, almacena las reservas y proporciona Turnstile para prevenir el abuso automatizado. El proveedor de correo transaccional recibe tu dirección de correo para enviarte el enlace de verificación. Para los pedidos con envío, compartimos con el servicio postal los datos necesarios para la entrega.',
          'Cuando sean aplicables las reglas del RGPD sobre transferencias a proveedores, se aplicarán las garantías correspondientes. Puedes escribirnos para consultar las garantías aplicables.',
        ] },
        { heading: 'Analítica de la tienda', paragraphs: [
          'Cuando la analítica está habilitada, OpenPanel actúa como nuestro encargado del tratamiento para este servicio. Utilizamos informes agregados sobre páginas vistas, fichas de producto consultadas, adiciones a la cesta y aperturas del formulario de reserva para entender y mejorar la tienda. La base jurídica es nuestro interés legítimo en medir y mejorar el funcionamiento de la tienda.',
          'Los eventos pueden incluir la ruta de la página sin parámetros de consulta, el idioma de la tienda, los productos seleccionados y las cantidades. OpenPanel puede tratar datos técnicos, como la dirección IP e información del navegador, para prestar el servicio. No enviamos a OpenPanel tus datos de contacto, tu dirección de entrega ni tus notas. La analítica no instala cookies ni utiliza el almacenamiento del navegador.',
        ] },
        { heading: 'Conservación', paragraphs: [
          'Conservamos los datos del pedido durante el tiempo necesario para gestionarlo y durante los plazos exigidos por la normativa mercantil y de conservación de registros aplicable.',
        ] },
        { heading: 'Tus derechos', paragraphs: [
          'Según el caso, puedes ejercer los derechos de acceso, rectificación, supresión, limitación, portabilidad y oposición. Escríbenos al correo de privacidad indicado arriba. También puedes presentar una reclamación ante la Agencia Española de Protección de Datos (AEPD).',
        ], link: aepd },
        { heading: 'Cookies', paragraphs: [
          'La tienda pública no instala cookies. Utiliza el almacenamiento de sesión del navegador para recordar tu cesta en la pestaña actual. La administración privada usa una cookie necesaria para iniciar sesión.',
        ] },
      ],
    },
  },
};
