const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
const config = {
  resolver: {
    // El proyecto vive en un disco NTFS (FUSE), que es lento para vigilar.
    // Excluimos las carpetas de build nativas: Gradle las borra/recrea durante
    // la compilación y eso hacía crashear al watcher de Metro (ENOENT).
    blockList: [
      /\/android\/build\/.*/,
      /\/android\/\.cxx\/.*/,
      /\/ios\/build\/.*/,
      /\/ios\/Pods\/.*/,
    ],
  },
};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);
