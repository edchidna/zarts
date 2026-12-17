'use strict';

const { Events } = require('discord.js');

const handlersByClient = new WeakMap();

function registerInteractionHandler(client, handler) {
  let handlers = handlersByClient.get(client);

  if (!handlers) {
    handlers = [];
    handlersByClient.set(client, handlers);

    client.on(Events.InteractionCreate, async interaction => {
      for (const registeredHandler of handlers) {
        try {
          await registeredHandler(interaction);
        } catch (error) {
          console.error('[Discord interaction handler failed]', error);
        }
      }
    });
  }

  handlers.push(handler);
}

module.exports = { registerInteractionHandler };
