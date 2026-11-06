'use strict';

// Interface and invoice wording by language. English is the source: a key missing from another language falls
// back to the English text. Emails and reminders stay in English. Dates are stored in English long form
// ("6 November 2026"); `localLong` rewrites them for display only.
const LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Español' },
  { code: 'fr', name: 'Français' },
  { code: 'de', name: 'Deutsch' },
];

const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const en = {
  // sidebar and pages
  new_invoice: 'New invoice', edit_invoice: 'Edit invoice', invoices: 'Invoices', no_invoices: 'No invoices yet', settings: 'Settings',
  update_available: 'Update available', restart: 'Restart', dismiss: 'Dismiss',
  // new invoice form
  client: 'Client', bill_to: 'Bill to', bill_to_ph: 'Jane Smith, Acme Ltd', address: 'Address', optional: 'Optional', project: 'Project',
  project_ph: 'Website redesign', invoice: 'Invoice', number: 'Number', date: 'Date', work: 'Work', description: 'Description', hrs: 'Hrs',
  rate: 'Rate', dup_line: 'Duplicate, next day', remove: 'Remove', reorder: 'Drag to reorder (Option + arrow keys)', reorder_label: 'Reorder line',
  add_line: 'Add line', warn_dates: 'Some work is dated after the invoice date.', save: 'Save', hours_n: '{n} hours', due_on: 'due {date}',
  generating: 'Generating…',
  // a saved invoice
  total: 'Total', sent: 'Sent', due: 'Due', paid: 'Paid', overdue_one: 'overdue {n} day', overdue_other: 'overdue {n} days', status: 'Status',
  st_draft: 'Draft', st_sent: 'Sent', st_paid: 'Paid', copy_email: 'Copy email', open_pdf: 'Open PDF', show_finder: 'Show in Finder', show_folder: 'Show in folder', edit: 'Edit',
  dup_new: 'Duplicate as new', remove_history: 'Remove from history', click_remove: 'Click again to remove',
  pdf_moved: 'The PDF has moved or been deleted.', copied_subject: 'Copied. Subject: {subject}',
  // settings
  saved: 'Saved', history_cleared: 'History cleared', click_clear: 'Click again to clear', clear_history: 'Clear history',
  g_you: 'You', g_tax: 'Tax', g_payment: 'Payment', g_wording: 'Wording', g_form: 'Invoice form', g_app: 'App',
  f_NAME: 'Name', f_ADDRESS: 'Address', f_EMAIL: 'Email', f_PHONE: 'Phone', f_VAT_NUMBER: 'VAT number', f_VAT_NOTE: 'VAT note',
  f_PAYMENT_TERMS_DAYS: 'Payment terms (days)', f_ACCOUNT_NAME: 'Account name', f_ACCOUNT_NUMBER: 'Account number', f_SORT_CODE: 'Sort code',
  f_DEFAULT_RATE: 'Hourly rate', f_CLOSING_NOTE: 'Closing line',
  h_ADDRESS: 'Street, town, postcode', h_VAT_NOTE: 'VAT not applicable', h_CLOSING_NOTE: 'Thanks,',
  show_address: 'Client address', appearance: 'Appearance', ap_system: 'System', ap_light: 'Light', ap_dark: 'Dark',
  invoice_style: 'Invoice style', style_classic: 'Classic', style_modern: 'Modern', style_minimal: 'Minimal', style_bold: 'Bold', style_compact: 'Compact',
  logo: 'Logo', choose: 'Choose…', change_logo: 'Change logo', accent: 'Accent colour', text_size: 'Text size', size_small: 'Small',
  size_medium: 'Medium', size_large: 'Large', font: 'Font', font_match: 'Match style', currency: 'Currency', keep_history: 'Keep invoice history',
  log_files: 'Log files', open_folder: 'Open folder', version: 'Version', history: 'History', language: 'Language',
  // the invoice document
  d_invoice: 'INVOICE', d_invoice_number: 'Invoice number:', d_invoice_date: 'Invoice date:', d_invoice_total: 'Total due', d_invoice_blank: '[Invoice number]',
  d_quote: 'QUOTE', d_quote_number: 'Quote number:', d_quote_date: 'Quote date:', d_quote_total: 'Total', d_quote_blank: '[Quote number]',
  d_credit: 'CREDIT NOTE', d_credit_number: 'Credit note number:', d_credit_date: 'Credit note date:', d_credit_total: 'Total credit', d_credit_blank: '[Credit note number]',
  d_vat: 'VAT number:', d_valid: 'Valid until:', d_credit_for: 'Credit for invoice:', d_bill_to: 'Bill to:', d_project: 'Project:', d_work: 'Work performed',
  d_col_date: 'Date', d_col_desc: 'Description', d_col_hours: 'Hours', d_col_rate: 'Rate', d_col_amount: 'Amount', d_total_hours: 'Total hours',
  d_pay: 'Payment details', d_acct_name: 'Account name:', d_acct_num: 'Account number:', d_sort: 'Sort code:', d_pay_ref: 'Payment reference:',
  d_pay_due: 'Payment due:', d_days: '{n} days', d_thanks: 'Thanks,', d_ph_desc: 'Description of work', d_ph_client: '[Client contact, Client company]',
  d_ph_project: '[Project name]',
  date_fmt: '{d} {m} {y}',
};
EN_MONTHS.forEach((m, i) => { en[`month_${i + 1}`] = m; });

const months = (list) => Object.fromEntries(list.map((m, i) => [`month_${i + 1}`, m]));

const es = {
  new_invoice: 'Nueva factura', edit_invoice: 'Editar factura', invoices: 'Facturas', no_invoices: 'Aún no hay facturas', settings: 'Ajustes',
  update_available: 'Actualización disponible', restart: 'Reiniciar', dismiss: 'Cerrar',
  client: 'Cliente', bill_to: 'Facturar a', bill_to_ph: 'Ana García, Acme S.L.', address: 'Dirección', optional: 'Opcional', project: 'Proyecto',
  project_ph: 'Rediseño web', invoice: 'Factura', number: 'Número', date: 'Fecha', work: 'Trabajo', description: 'Descripción', hrs: 'H',
  rate: 'Tarifa', dup_line: 'Duplicar, día siguiente', remove: 'Eliminar', reorder: 'Arrastra para reordenar (Opción + flechas)', reorder_label: 'Reordenar línea',
  add_line: 'Añadir línea', warn_dates: 'Hay trabajo con fecha posterior a la de la factura.', save: 'Guardar', hours_n: '{n} horas', due_on: 'vence el {date}',
  generating: 'Generando…',
  total: 'Total', sent: 'Enviada', due: 'Vencimiento', paid: 'Pagada', overdue_one: 'vencida hace {n} día', overdue_other: 'vencida hace {n} días', status: 'Estado',
  st_draft: 'Borrador', st_sent: 'Enviada', st_paid: 'Pagada', copy_email: 'Copiar correo', open_pdf: 'Abrir PDF', show_finder: 'Mostrar en Finder', show_folder: 'Mostrar en carpeta', edit: 'Editar',
  dup_new: 'Duplicar como nueva', remove_history: 'Quitar del historial', click_remove: 'Pulsa otra vez para quitar',
  pdf_moved: 'El PDF se ha movido o eliminado.', copied_subject: 'Copiado. Asunto: {subject}',
  saved: 'Guardado', history_cleared: 'Historial borrado', click_clear: 'Pulsa otra vez para borrar', clear_history: 'Borrar historial',
  g_you: 'Tú', g_tax: 'Impuestos', g_payment: 'Pago', g_wording: 'Texto', g_form: 'Formulario de factura', g_app: 'App',
  f_NAME: 'Nombre', f_ADDRESS: 'Dirección', f_EMAIL: 'Correo', f_PHONE: 'Teléfono', f_VAT_NUMBER: 'NIF/IVA', f_VAT_NOTE: 'Nota de IVA',
  f_PAYMENT_TERMS_DAYS: 'Plazo de pago (días)', f_ACCOUNT_NAME: 'Titular de la cuenta', f_ACCOUNT_NUMBER: 'Número de cuenta', f_SORT_CODE: 'Código bancario',
  f_DEFAULT_RATE: 'Tarifa por hora', f_CLOSING_NOTE: 'Línea final',
  h_ADDRESS: 'Calle, ciudad, código postal', h_VAT_NOTE: 'IVA no aplicable', h_CLOSING_NOTE: 'Gracias,',
  show_address: 'Dirección del cliente', appearance: 'Apariencia', ap_system: 'Sistema', ap_light: 'Claro', ap_dark: 'Oscuro',
  invoice_style: 'Estilo de factura', style_classic: 'Clásico', style_modern: 'Moderno', style_minimal: 'Mínimo', style_bold: 'Destacado', style_compact: 'Compacto',
  logo: 'Logotipo', choose: 'Elegir…', change_logo: 'Cambiar logotipo', accent: 'Color de acento', text_size: 'Tamaño del texto', size_small: 'Pequeño',
  size_medium: 'Mediano', size_large: 'Grande', font: 'Tipografía', font_match: 'Según el estilo', currency: 'Moneda', keep_history: 'Guardar historial de facturas',
  log_files: 'Archivos de registro', open_folder: 'Abrir carpeta', version: 'Versión', history: 'Historial', language: 'Idioma',
  d_invoice: 'FACTURA', d_invoice_number: 'Número de factura:', d_invoice_date: 'Fecha de factura:', d_invoice_total: 'Total a pagar', d_invoice_blank: '[Número de factura]',
  d_quote: 'PRESUPUESTO', d_quote_number: 'Número de presupuesto:', d_quote_date: 'Fecha del presupuesto:', d_quote_total: 'Total', d_quote_blank: '[Número de presupuesto]',
  d_credit: 'NOTA DE ABONO', d_credit_number: 'Número de abono:', d_credit_date: 'Fecha del abono:', d_credit_total: 'Total abonado', d_credit_blank: '[Número de abono]',
  d_vat: 'NIF/IVA:', d_valid: 'Válido hasta:', d_credit_for: 'Abono de la factura:', d_bill_to: 'Facturar a:', d_project: 'Proyecto:', d_work: 'Trabajo realizado',
  d_col_date: 'Fecha', d_col_desc: 'Descripción', d_col_hours: 'Horas', d_col_rate: 'Tarifa', d_col_amount: 'Importe', d_total_hours: 'Total de horas',
  d_pay: 'Datos de pago', d_acct_name: 'Titular de la cuenta:', d_acct_num: 'Número de cuenta:', d_sort: 'Código bancario:', d_pay_ref: 'Referencia de pago:',
  d_pay_due: 'Vencimiento del pago:', d_days: '{n} días', d_thanks: 'Gracias,', d_ph_desc: 'Descripción del trabajo', d_ph_client: '[Contacto del cliente, Empresa]',
  d_ph_project: '[Nombre del proyecto]',
  date_fmt: '{d} de {m} de {y}',
  ...months(['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']),
};

const fr = {
  new_invoice: 'Nouvelle facture', edit_invoice: 'Modifier la facture', invoices: 'Factures', no_invoices: 'Aucune facture', settings: 'Réglages',
  update_available: 'Mise à jour disponible', restart: 'Redémarrer', dismiss: 'Fermer',
  client: 'Client', bill_to: 'Facturer à', bill_to_ph: 'Marie Dupont, Acme SARL', address: 'Adresse', optional: 'Facultatif', project: 'Projet',
  project_ph: 'Refonte du site', invoice: 'Facture', number: 'Numéro', date: 'Date', work: 'Travail', description: 'Description', hrs: 'H',
  rate: 'Tarif', dup_line: 'Dupliquer, jour suivant', remove: 'Supprimer', reorder: 'Glisser pour réordonner (Option + flèches)', reorder_label: 'Réordonner la ligne',
  add_line: 'Ajouter une ligne', warn_dates: 'Du travail est daté après la date de la facture.', save: 'Enregistrer', hours_n: '{n} heures', due_on: 'échéance {date}',
  generating: 'Création…',
  total: 'Total', sent: 'Envoyée', due: 'Échéance', paid: 'Payée', overdue_one: 'en retard de {n} jour', overdue_other: 'en retard de {n} jours', status: 'Statut',
  st_draft: 'Brouillon', st_sent: 'Envoyée', st_paid: 'Payée', copy_email: 'Copier l’e-mail', open_pdf: 'Ouvrir le PDF', show_finder: 'Afficher dans le Finder', show_folder: 'Afficher dans le dossier', edit: 'Modifier',
  dup_new: 'Dupliquer en nouvelle', remove_history: 'Retirer de l’historique', click_remove: 'Cliquez encore pour retirer',
  pdf_moved: 'Le PDF a été déplacé ou supprimé.', copied_subject: 'Copié. Objet : {subject}',
  saved: 'Enregistré', history_cleared: 'Historique effacé', click_clear: 'Cliquez encore pour effacer', clear_history: 'Effacer l’historique',
  g_you: 'Vous', g_tax: 'TVA', g_payment: 'Paiement', g_wording: 'Texte', g_form: 'Formulaire de facture', g_app: 'App',
  f_NAME: 'Nom', f_ADDRESS: 'Adresse', f_EMAIL: 'E-mail', f_PHONE: 'Téléphone', f_VAT_NUMBER: 'N° de TVA', f_VAT_NOTE: 'Mention de TVA',
  f_PAYMENT_TERMS_DAYS: 'Délai de paiement (jours)', f_ACCOUNT_NAME: 'Titulaire du compte', f_ACCOUNT_NUMBER: 'Numéro de compte', f_SORT_CODE: 'Code banque',
  f_DEFAULT_RATE: 'Tarif horaire', f_CLOSING_NOTE: 'Formule de fin',
  h_ADDRESS: 'Rue, ville, code postal', h_VAT_NOTE: 'TVA non applicable', h_CLOSING_NOTE: 'Merci,',
  show_address: 'Adresse du client', appearance: 'Apparence', ap_system: 'Système', ap_light: 'Clair', ap_dark: 'Sombre',
  invoice_style: 'Style de facture', style_classic: 'Classique', style_modern: 'Moderne', style_minimal: 'Minimal', style_bold: 'Affirmé', style_compact: 'Compact',
  logo: 'Logo', choose: 'Choisir…', change_logo: 'Changer le logo', accent: 'Couleur d’accent', text_size: 'Taille du texte', size_small: 'Petite',
  size_medium: 'Moyenne', size_large: 'Grande', font: 'Police', font_match: 'Selon le style', currency: 'Devise', keep_history: 'Garder l’historique des factures',
  log_files: 'Fichiers journaux', open_folder: 'Ouvrir le dossier', version: 'Version', history: 'Historique', language: 'Langue',
  d_invoice: 'FACTURE', d_invoice_number: 'Numéro de facture :', d_invoice_date: 'Date de facture :', d_invoice_total: 'Total à payer', d_invoice_blank: '[Numéro de facture]',
  d_quote: 'DEVIS', d_quote_number: 'Numéro de devis :', d_quote_date: 'Date du devis :', d_quote_total: 'Total', d_quote_blank: '[Numéro de devis]',
  d_credit: 'AVOIR', d_credit_number: 'Numéro d’avoir :', d_credit_date: 'Date de l’avoir :', d_credit_total: 'Total de l’avoir', d_credit_blank: '[Numéro d’avoir]',
  d_vat: 'N° de TVA :', d_valid: 'Valable jusqu’au :', d_credit_for: 'Avoir sur la facture :', d_bill_to: 'Facturer à :', d_project: 'Projet :', d_work: 'Travail réalisé',
  d_col_date: 'Date', d_col_desc: 'Description', d_col_hours: 'Heures', d_col_rate: 'Tarif', d_col_amount: 'Montant', d_total_hours: 'Total des heures',
  d_pay: 'Coordonnées de paiement', d_acct_name: 'Titulaire du compte :', d_acct_num: 'Numéro de compte :', d_sort: 'Code banque :', d_pay_ref: 'Référence de paiement :',
  d_pay_due: 'Échéance de paiement :', d_days: '{n} jours', d_thanks: 'Merci,', d_ph_desc: 'Description du travail', d_ph_client: '[Contact du client, Société]',
  d_ph_project: '[Nom du projet]',
  date_fmt: '{d} {m} {y}',
  ...months(['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']),
};

const de = {
  new_invoice: 'Neue Rechnung', edit_invoice: 'Rechnung bearbeiten', invoices: 'Rechnungen', no_invoices: 'Noch keine Rechnungen', settings: 'Einstellungen',
  update_available: 'Update verfügbar', restart: 'Neu starten', dismiss: 'Schließen',
  client: 'Kunde', bill_to: 'Rechnung an', bill_to_ph: 'Anna Schmidt, Acme', address: 'Adresse', optional: 'Optional', project: 'Projekt',
  project_ph: 'Website-Relaunch', invoice: 'Rechnung', number: 'Nummer', date: 'Datum', work: 'Leistungen', description: 'Beschreibung', hrs: 'Std.',
  rate: 'Satz', dup_line: 'Duplizieren, nächster Tag', remove: 'Entfernen', reorder: 'Zum Umsortieren ziehen (Option + Pfeiltasten)', reorder_label: 'Zeile umsortieren',
  add_line: 'Zeile hinzufügen', warn_dates: 'Einige Leistungen liegen nach dem Rechnungsdatum.', save: 'Sichern', hours_n: '{n} Stunden', due_on: 'fällig am {date}',
  generating: 'Wird erstellt…',
  total: 'Gesamt', sent: 'Gesendet', due: 'Fällig', paid: 'Bezahlt', overdue_one: '{n} Tag überfällig', overdue_other: '{n} Tage überfällig', status: 'Status',
  st_draft: 'Entwurf', st_sent: 'Gesendet', st_paid: 'Bezahlt', copy_email: 'E-Mail kopieren', open_pdf: 'PDF öffnen', show_finder: 'Im Finder zeigen', show_folder: 'Im Ordner zeigen', edit: 'Bearbeiten',
  dup_new: 'Als neue duplizieren', remove_history: 'Aus dem Verlauf entfernen', click_remove: 'Zum Entfernen erneut klicken',
  pdf_moved: 'Die PDF wurde verschoben oder gelöscht.', copied_subject: 'Kopiert. Betreff: {subject}',
  saved: 'Gesichert', history_cleared: 'Verlauf gelöscht', click_clear: 'Zum Löschen erneut klicken', clear_history: 'Verlauf löschen',
  g_you: 'Du', g_tax: 'Steuer', g_payment: 'Zahlung', g_wording: 'Text', g_form: 'Rechnungsformular', g_app: 'App',
  f_NAME: 'Name', f_ADDRESS: 'Adresse', f_EMAIL: 'E-Mail', f_PHONE: 'Telefon', f_VAT_NUMBER: 'USt-IdNr.', f_VAT_NOTE: 'Steuerhinweis',
  f_PAYMENT_TERMS_DAYS: 'Zahlungsziel (Tage)', f_ACCOUNT_NAME: 'Kontoinhaber', f_ACCOUNT_NUMBER: 'Kontonummer', f_SORT_CODE: 'Bankleitzahl',
  f_DEFAULT_RATE: 'Stundensatz', f_CLOSING_NOTE: 'Schlusszeile',
  h_ADDRESS: 'Straße, Ort, Postleitzahl', h_VAT_NOTE: 'Umsatzsteuer nicht anwendbar', h_CLOSING_NOTE: 'Danke,',
  show_address: 'Kundenadresse', appearance: 'Darstellung', ap_system: 'System', ap_light: 'Hell', ap_dark: 'Dunkel',
  invoice_style: 'Rechnungsstil', style_classic: 'Klassisch', style_modern: 'Modern', style_minimal: 'Minimal', style_bold: 'Kräftig', style_compact: 'Kompakt',
  logo: 'Logo', choose: 'Auswählen…', change_logo: 'Logo ändern', accent: 'Akzentfarbe', text_size: 'Textgröße', size_small: 'Klein',
  size_medium: 'Mittel', size_large: 'Groß', font: 'Schrift', font_match: 'Passend zum Stil', currency: 'Währung', keep_history: 'Rechnungsverlauf behalten',
  log_files: 'Protokolldateien', open_folder: 'Ordner öffnen', version: 'Version', history: 'Verlauf', language: 'Sprache',
  d_invoice: 'RECHNUNG', d_invoice_number: 'Rechnungsnummer:', d_invoice_date: 'Rechnungsdatum:', d_invoice_total: 'Zu zahlen', d_invoice_blank: '[Rechnungsnummer]',
  d_quote: 'ANGEBOT', d_quote_number: 'Angebotsnummer:', d_quote_date: 'Angebotsdatum:', d_quote_total: 'Gesamt', d_quote_blank: '[Angebotsnummer]',
  d_credit: 'GUTSCHRIFT', d_credit_number: 'Gutschriftnummer:', d_credit_date: 'Gutschriftdatum:', d_credit_total: 'Gutschrift gesamt', d_credit_blank: '[Gutschriftnummer]',
  d_vat: 'USt-IdNr.:', d_valid: 'Gültig bis:', d_credit_for: 'Gutschrift zu Rechnung:', d_bill_to: 'Rechnung an:', d_project: 'Projekt:', d_work: 'Erbrachte Leistungen',
  d_col_date: 'Datum', d_col_desc: 'Beschreibung', d_col_hours: 'Stunden', d_col_rate: 'Satz', d_col_amount: 'Betrag', d_total_hours: 'Stunden gesamt',
  d_pay: 'Zahlungsangaben', d_acct_name: 'Kontoinhaber:', d_acct_num: 'Kontonummer:', d_sort: 'Bankleitzahl:', d_pay_ref: 'Verwendungszweck:',
  d_pay_due: 'Zahlbar bis:', d_days: '{n} Tage', d_thanks: 'Danke,', d_ph_desc: 'Beschreibung der Leistung', d_ph_client: '[Ansprechpartner, Firma]',
  d_ph_project: '[Projektname]',
  date_fmt: '{d}. {m} {y}',
  ...months(['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']),
};

const DICTS = { en, es, fr, de };
const known = (code) => (DICTS[code] ? code : 'en');
const fill = (text, vars) => String(text).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] !== undefined ? vars[k] : m));

// Everything one language needs, with English filling any gap. Sent to the window as one object.
const strings = (code) => ({ ...en, ...DICTS[known(code)] });
const translator = (code) => {
  const dict = strings(code);
  return (key, vars) => fill(dict[key] ?? key, vars);
};

// "6 November 2026" (English long date) in the chosen language; anything else comes back unchanged.
function localLong(text, code) {
  const m = /^(\d{1,2}) ([A-Za-z]+) (\d{4})$/.exec(String(text || '').trim());
  const index = m ? EN_MONTHS.indexOf(m[2]) : -1;
  if (index < 0) return text;
  const dict = strings(code);
  return fill(dict.date_fmt, { d: Number(m[1]), m: dict[`month_${index + 1}`], y: m[3] });
}

module.exports = { LANGUAGES, DICTS, strings, translator, localLong, fill, known };
