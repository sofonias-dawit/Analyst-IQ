module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  rootDir: 'src',
  testRegex: '.*\\.spec\\.ts$',
  transform: {
    '^.+\\.ts$': 'ts-jest',
  },
  moduleNameMapper: {
    '^@analystiq/shared$': '<rootDir>/../../../packages/shared/src',
    '^@analystiq/core$': '<rootDir>/../../../packages/core/src',
  },
};
