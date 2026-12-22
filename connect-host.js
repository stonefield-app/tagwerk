// Sign in with Apple only returns to the addresses listed for the Services ID (Apple Developer › Identifiers ›
// app.stonefield.tagwerk.web). Until feina.stonefield.app is listed there (app/docs/launch.md), this page signs in on
// the old address, which has the same pages; then change APPLE_HOST to feina.stonefield.app and publish.
const APPLE_HOST = "tagwerk.stonefield.app";
if (location.hostname.endsWith(".stonefield.app") && location.hostname !== APPLE_HOST) {
  location.replace(`https://${APPLE_HOST}${location.pathname}${location.search}`);
}
