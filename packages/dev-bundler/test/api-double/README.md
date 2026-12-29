# API test double

Used only by the tests of the development bundler. It is not Blood Video's writing API, which lives in `packages/api`.

It has just enough to prove that imports are redirected, that React and react-reconciler run without a DOM, and that each host element knows its source position. It does not lay out or draw anything.
