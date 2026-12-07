// Imported by subpath, not from the package root: the root re-exports all 18
// weights and italics, which drags ~6MB of unused .ttf into the bundle.
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import type { PropsWithChildren } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppProvider } from './src/context/AppContext';
import { CirclesProvider } from './src/features/circles/context/CirclesProvider';
import { EmsProvider } from './src/features/ems/context/EmsContext';
import { GatewayProvider } from './src/features/gateway/context/GatewayContext';
import { ParkingProvider } from './src/features/parking/context/ParkingContext';
import { ThemeProvider } from './src/context/ThemeContext';
import { AppNavigator } from './src/navigation/AppNavigator';
import { colors } from './src/theme';
import { installWebFormStyles } from './src/utils/webFormStyles';
import { installWebZoomLock } from './src/utils/webZoomLock';

installWebFormStyles();
installWebZoomLock();

/** The store build's stand-in while Health Passport is left out (see below). */
function WithoutHealth({ children }: PropsWithChildren) {
  return <>{children}</>;
}

/**
 * Health Passport's provider: a require behind a check written out in full, like AppNavigator's health screens, so
 * the store build leaves Health out of the bundle while Google Play's organization account is pending (flags.health).
 */
const HealthProvider =
  process.env.EXPO_PUBLIC_STORE_MODE === '1'
    ? WithoutHealth
    : // eslint-disable-next-line @typescript-eslint/no-require-imports
      (require('./src/features/health/context/HealthContext') as typeof import('./src/features/health/context/HealthContext')).HealthProvider;


export default function App() {
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  return (
    // The root view paints the brand colour behind everything, including the
    // status bar area, so the window's default white never shows through.
    <View style={styles.root}>
      <SafeAreaProvider>
        <ThemeProvider>
          <AppProvider>
            <EmsProvider>
              {/* Stops Family Circle's location updates when the resident signs out. */}
              <CirclesProvider>
                <GatewayProvider>
                  {/* Parking from the backend; it asks only while a parking screen is open. */}
                  <ParkingProvider>
                    <HealthProvider>
                      {/* Every screen is dark, so light status bar content is the default. */}
                      <StatusBar style="light" />
                      {fontsLoaded ? <AppNavigator /> : <View style={styles.splash} />}
                    </HealthProvider>
                  </ParkingProvider>
                </GatewayProvider>
              </CirclesProvider>
            </EmsProvider>
          </AppProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  splash: {
    flex: 1,
    backgroundColor: colors.background,
  },
});
