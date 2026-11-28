'use strict';
const crypto = require('crypto');

const sysId = () => crypto.randomBytes(16).toString('hex');
// ServiceNow glide_date_time format, UTC: "YYYY-MM-DD HH:mm:ss"
const now = () => new Date().toISOString().replace('T', ' ').slice(0, 19);

module.exports = { sysId, now };
