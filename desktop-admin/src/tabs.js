'use strict';

/** Sections of the console. 'app' is the ordinary PDF tools editor, so an admin keeps every user feature. */
const TABS = [
  { id: 'dashboard', label: 'Dashboard', path: '/admin-dashboard.html' },
  { id: 'app', label: 'PDF tools', path: '/' },
  { id: 'workspace', label: 'Browser workspace', path: '/workspace.html' },
  { id: 'users', label: 'Users', path: '/admin-users.html' },
  { id: 'tools', label: 'Tool switches', path: '/admin-features.html' },
  { id: 'catalogue', label: 'All tools', path: '/tools.html' },
  { id: 'pdftools', label: 'Offline PDF tools', path: '/pdf-tools.html' },
  { id: 'utilities', label: 'Utilities', path: '/utilities.html' },
  { id: 'images', label: 'Image tools', path: '/images.html' },
  { id: 'checks', label: 'PDF checks', path: '/pdf-checks.html' },
  { id: 'convert', label: 'Convert files', path: '/converters.html' },
  { id: 'einvoice', label: 'E-invoices', path: '/einvoice.html' },
  { id: 'documents', label: 'Create documents', path: '/documents.html' },
  { id: 'audit', label: 'Audit log', path: '/admin-audit.html' },
  { id: 'developer', label: 'Developer', path: '/developer.html' },
];

module.exports = { TABS };
