// Set up the app navigation and floating menu.
import { router, Stack, useGlobalSearchParams, usePathname } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { useEffect, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { API_URL } from "../constants/api";

// Active program information returned by the backend.
type ActiveProgram = {
    id: number;
    current_week: number;
    selected_weeks: number;
    status: string;
};

// Display the navigation menu above the current screen.
function FloatingNavigation() {
    const pathname = usePathname();
    const params = useGlobalSearchParams<{
        id?: string;
        programId?: string;
    }>();
    const insets = useSafeAreaInsets();
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);

    // This ID is only the program being viewed, not necessarily the active one.
    const routeProgramId = pathname.startsWith("/program/")
        ? params.id
        : pathname.startsWith("/workout-split/") || pathname.startsWith("/workout-plan/") || pathname.startsWith("/progress/")
            ? params.programId
            : undefined;

    // Close the menu when the route changes.
    useEffect(() => { setOpen(false); }, [pathname]);

    // The menu is only available after signing in.
    if (pathname === "/" || pathname === "/sign-in" || pathname === "/sign-up")
        return null;

    // Handle menu selections and look up the active program when needed.
    async function navigate(destination: "home" | "programs" | "view" | "edit") {
        setOpen(false);

        if (destination === "home") {
            router.replace("/home");
            return;
        }

        if (destination === "programs") {
            router.replace("/programs");
            return;
        }

        if (busy)
            return;
        setBusy(true);

        try {
            // Editing a specific program should never switch which program is active.
            if (destination === "edit" && routeProgramId) {
                router.replace({ pathname: "/workout-split/[programId]", params: { programId: String(routeProgramId) } });
                return;
            }

            // Get the saved JWT before requesting the active program.
            const token = await SecureStore.getItemAsync("access_token");

            if (!token) {
                router.replace("/sign-in");
                return;
            }

            const response = await fetch(`${API_URL}/programs/active`, {
                headers: { Authorization: `Bearer ${token}` },
            });

            if (response.status === 401) {
                await SecureStore.deleteItemAsync("access_token");

                router.replace("/sign-in");
                return;
            }

            if (!response.ok)
                throw new Error("Unable to load the current program.");

            const program: ActiveProgram | null = await response.json();

            if (!program) {
                Alert.alert("No Active Program", "Start a saved program from All Programs first.", [
                    { text: "Cancel", style: "cancel" },
                    { text: "All Programs", onPress: () => router.replace("/programs") },
                ]);
                return;
            }

            if (destination === "view") {
                // Open the current calendar week without carrying over a previous week selection.
                router.replace({ pathname: "/workout-plan/[programId]", params: { programId: String(program.id) } });
            }
            else {
                router.replace({ pathname: "/workout-split/[programId]", params: { programId: String(program.id) } });
            }
        }
        catch (error) {
            Alert.alert("Error", error instanceof Error ? error.message : "Unable to open program.");
        }
        finally {
            setBusy(false);
        }
    }

    return (<View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {open && (<>
          <Pressable style={styles.dismiss} onPress={() => setOpen(false)}/>
          <View style={[styles.menu, { bottom: insets.bottom + 94 }]}>
            <TouchableOpacity style={styles.option} onPress={() => navigate("home")}><Text style={styles.optionText}>Home</Text></TouchableOpacity>
            <TouchableOpacity style={styles.option} onPress={() => navigate("programs")}><Text style={styles.optionText}>All Programs</Text></TouchableOpacity>
            <TouchableOpacity style={styles.option} onPress={() => navigate("view")}><Text style={styles.optionText}>Current Program</Text></TouchableOpacity>
            <TouchableOpacity style={styles.option} onPress={() => navigate("edit")}><Text style={styles.optionText}>Edit Program</Text></TouchableOpacity>
          </View>
        </>)}

      <TouchableOpacity accessibilityLabel={open ? "Close navigation menu" : "Open navigation menu"} accessibilityRole="button" style={[styles.fab, { bottom: insets.bottom + 22 }]} onPress={() => setOpen(value => !value)}>
        <Text style={styles.fabText}>{open ? "×" : "☰"}</Text>
      </TouchableOpacity>
    </View>);
}

// Render the navigation stack and shared floating menu.
export default function RootLayout() {
    return (<View style={{ flex: 1 }}>
      <Stack screenOptions={{ headerShown: false }}/>
      <FloatingNavigation />
    </View>);
}

// Screen styles.
const styles = StyleSheet.create({
    dismiss: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.25)" },

    fab: {
        position: "absolute", right: 22, width: 58, height: 58, borderRadius: 29,
        backgroundColor: "#3478f6", justifyContent: "center", alignItems: "center",
        elevation: 10, shadowColor: "#000", shadowOpacity: 0.3, shadowRadius: 8,
    },

    fabText: { color: "#fff", fontSize: 27, fontWeight: "bold" },

    menu: {
        position: "absolute", right: 22, width: 210, borderRadius: 14,
        backgroundColor: "#252525", paddingVertical: 6, elevation: 12,
        shadowColor: "#000", shadowOpacity: 0.4, shadowRadius: 12,
    },

    option: { paddingHorizontal: 18, paddingVertical: 15 },

    optionText: { color: "#fff", fontSize: 16, fontWeight: "600" },
});
