const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
const config = {
  transformer: {
    // Diferir la evaluación de los módulos require() hasta el primer uso.
    // Reduce el trabajo del cold start sin cambiar el orden de los efectos.
    getTransformOptions: async () => ({
      transform: {
        experimentalImportSupport: false,
        inlineRequires: true,
      },
    }),
  },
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
