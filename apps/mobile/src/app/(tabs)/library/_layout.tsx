import { Stack } from "expo-router"
import { colors, fonts } from "../../../theme"

export default function LibraryStack() {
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
      <Stack.Screen name="narrate-again" options={{ title: "Narrate again" }} />
      <Stack.Screen name="review" options={{ title: "Review" }} />
      <Stack.Screen name="index" options={{ title: "Library", headerLargeTitle: false, headerTransparent: false, headerStyle: { backgroundColor: colors.background } }} />
    </Stack>
  )
}
