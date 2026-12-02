import { Stack } from "expo-router"
import { colors, fonts } from "../../../theme"

export default function SettingsStack() {
  return (
    <Stack
      screenOptions={{
        headerLargeTitle: true,
        headerTransparent: true,
        headerLargeTitleStyle: { fontFamily: fonts.bold, color: colors.text },
        headerTitleStyle: { fontFamily: fonts.bold, color: colors.text },
        headerTintColor: colors.accent,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="index" options={{ title: "Settings" }} />
      <Stack.Screen name="pronunciations" options={{ title: "Pronunciations" }} />
    </Stack>
  )
}
