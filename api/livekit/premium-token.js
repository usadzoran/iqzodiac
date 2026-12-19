'use strict';

const handleAdultLiveToken = require('../../lib/premium-live-token');

module.exports = async (request, response) => {
  try {
    await handleAdultLiveToken(request, response);
  } catch (error) {
    if (response.headersSent) return;
    response.statusCode = 503;
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.end(JSON.stringify({
      error: {
        code: 'premium_live_service_error',
        message: 'Premium Live token service is temporarily unavailable.',
      },
    }));
  }
};
