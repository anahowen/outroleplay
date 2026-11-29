'use strict';
// Função serverless única: todas as rotas /api/* passam pelo roteador.
module.exports = require('../server/router');
module.exports.config = { api: { bodyParser: false } };
