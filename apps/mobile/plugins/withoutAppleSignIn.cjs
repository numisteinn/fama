"use strict"

const { createRunOncePlugin } = require("expo/config-plugins")

// Expo auto-applies the Apple plugin when installed, even with usesAppleSignIn=false.
// Register a no-op under the same name so local builds skip the entitlement.
module.exports = createRunOncePlugin((config) => config, "expo-apple-authentication")
