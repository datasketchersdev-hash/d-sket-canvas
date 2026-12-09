'use strict';

const noDirectApiCallInComponent = require('./rules/no-direct-api-call-in-component.cjs');

module.exports = {
  rules: {
    'no-direct-api-call-in-component': noDirectApiCallInComponent,
  },
};
