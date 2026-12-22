module.exports = {
  preset: 'jest-expo',
  modulePaths: ['<rootDir>/node_modules'],
  roots: ['<rootDir>/__tests__'],
  moduleNameMapper: { '^@shared/(.*)$': '<rootDir>/../shared/$1', '^@/(.*)$': '<rootDir>/src/$1' },
};
