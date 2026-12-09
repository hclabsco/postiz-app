export default {
  displayName: 'nestjs-libraries',
  testEnvironment: 'node',
  rootDir: '../..',
  roots: ['<rootDir>/libraries/nestjs-libraries/src'],
  transform: {
    '^.+\\.[tj]s$': [
      'ts-jest',
      { tsconfig: '<rootDir>/libraries/nestjs-libraries/tsconfig.lib.json', isolatedModules: true },
    ],
  },
  moduleNameMapper: {
    '^@gitroom/helpers/(.*)$': '<rootDir>/libraries/helpers/src/$1',
    '^@gitroom/nestjs-libraries/(.*)$': '<rootDir>/libraries/nestjs-libraries/src/$1',
  },
  moduleFileExtensions: ['ts', 'js', 'json'],
};
