// Check the saved login session and route the user to the correct screen.
import { Redirect } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { API_URL } from "../constants/api";

export default function Index() {
    const [isAuthenticated, setIsAuthenticated] = useState(false);
    const [loading, setLoading] = useState(true);

    // Check authentication when the app opens.
    useEffect(() => {
        async function checkLogin() {
            try {
                // Get the saved JWT.
                const token = await SecureStore.getItemAsync("access_token");

                if (!token) {
                    setIsAuthenticated(false);
                    return;
                }

                // Check that the token is still valid.
                const response = await fetch(`${API_URL}/account`, {
                    headers: {
                        Authorization: `Bearer ${token}`,
                    },
                });

                if (response.ok) {
                    setIsAuthenticated(true);
                }
                else {
                    // Remove an expired or invalid token.
                    await SecureStore.deleteItemAsync("access_token");
                    setIsAuthenticated(false);
                }
            }
            catch (error) {
                console.error("Authentication check failed:", error);
                setIsAuthenticated(false);
            }
            finally {
                setLoading(false);
            }
        }
        checkLogin();
    }, []);

    // Show a loading indicator until the authentication check finishes.
    if (loading) {
        return (<View style={styles.container}>
        <ActivityIndicator size="large"/>
      </View>);
    }

    // Open the home screen for an authenticated user.
    if (isAuthenticated) {
        return <Redirect href="/home"/>;
    }
    return <Redirect href="/sign-in"/>;
}

// Screen styles.
const styles = StyleSheet.create({
    container: {
        flex: 1,
        justifyContent: "center",
        alignItems: "center",
        backgroundColor: "#111111",
    },
});
