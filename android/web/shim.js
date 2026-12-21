// Gives the extension's code the bits of Chrome it expects, backed by the phone (Store.java)
window.chrome = {
  storage: { local: {
    get: async (defaults) => ({ ...defaults, ...JSON.parse(Native.load()) }),
    set: async (changes) => Native.save(JSON.stringify(changes)),
  } },
  alarms: { create: async () => {} }, // BlockService checks the clock instead
};
