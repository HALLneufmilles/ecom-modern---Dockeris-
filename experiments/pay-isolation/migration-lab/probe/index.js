'use strict';
const { Module } = require('@medusajs/framework/utils');
// No models, loaders, providers, links, jobs, service operations or external I/O.
class DisposableProbeService {}
module.exports = Module('r649Probe', { service: DisposableProbeService });
