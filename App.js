import React, { useEffect, useMemo, useState } from "react";
import {
  SafeAreaView, ScrollView, View, Text, TextInput, Pressable,
  StyleSheet, StatusBar, Alert, KeyboardAvoidingView, Platform
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import MapView, { Marker, Polyline } from "react-native-maps";

const STORE_KEY = "nightcab_v1";
const money = (n) => Math.max(0, Math.round(Number(n) || 0)).toLocaleString("en-US");
const initialTrip = {
  driver: "Driver", carNumber: "7J / 2291",
  pickup: "Yangon, Myanmar", destination: "Yangon, Myanmar",
  startTime: new Date().toLocaleString(), endTime: "",
  distanceKm: "11.69", baseFare: "5000", ratePerKm: "1000",
  speed: "--", total: 16690, status: "Completed"
};

function Field({ label, value, onChangeText, keyboardType = "default", placeholder }) {
  return <View style={s.fieldWrap}>
    <Text style={s.fieldLabel}>{label}</Text>
    <TextInput value={value} onChangeText={onChangeText} keyboardType={keyboardType}
      placeholder={placeholder} placeholderTextColor="#68758B"
      style={s.input} />
  </View>;
}
function Action({ title, onPress, secondary = false, danger = false }) {
  return <Pressable onPress={onPress} style={[s.action, secondary && s.secondary, danger && s.danger]}>
    <Text style={[s.actionText, secondary && s.secondaryText]}>{title}</Text>
  </Pressable>;
}
function Section({ title, children }) {
  return <View style={s.card}><Text style={s.sectionTitle}>{title}</Text>{children}</View>;
}

export default function App() {
  const [loggedIn, setLoggedIn] = useState(false);
  const [driver, setDriver] = useState("");
  const [password, setPassword] = useState("");
  const [driverName, setDriverName] = useState("Pyae Phyo");
  const [carNumber, setCarNumber] = useState("7J / 2291");
  const [screen, setScreen] = useState("home");
  const [history, setHistory] = useState([]);
  const [distance, setDistance] = useState("11.69");
  const [baseFare, setBaseFare] = useState("5000");
  const [rate, setRate] = useState("1000");
  const [pickup, setPickup] = useState("Current location");
  const [destination, setDestination] = useState("");
  const [coords, setCoords] = useState(null);
  const [route, setRoute] = useState([]);
  const [gpsStatus, setGpsStatus] = useState("GPS not started");
  const [activeTrip, setActiveTrip] = useState(false);
  const [tripStarted, setTripStarted] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORE_KEY);
        if (raw) {
          const saved = JSON.parse(raw);
          setHistory(saved.history || []);
          setDriverName(saved.driverName || "Pyae Phyo");
          setCarNumber(saved.carNumber || "7J / 2291");
        }
      } catch {}
    })();
  }, []);

  useEffect(() => {
    AsyncStorage.setItem(STORE_KEY, JSON.stringify({ history, driverName, carNumber })).catch(() => {});
  }, [history, driverName, carNumber]);

  const total = useMemo(() =>
    Math.max(0, Math.round((Number(baseFare) || 0) + (Number(distance) || 0) * (Number(rate) || 0))),
    [baseFare, distance, rate]);

  async function startGPS() {
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== "granted") {
        Alert.alert("Location permission", "GPS အသုံးပြုရန် Location permission ခွင့်ပြုပေးပါ။");
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const point = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      setCoords(point);
      setRoute(old => [...old, point]);
      setGpsStatus("GPS connected");
      setPickup(`${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)}`);
    } catch {
      Alert.alert("GPS error", "တည်နေရာရယူ၍မရပါ။ GPS ဖွင့်ထားကြောင်း စစ်ဆေးပါ။");
    }
  }

  async function addGPSPoint() {
    try {
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const point = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      setCoords(point);
      setRoute(old => [...old, point]);
      setGpsStatus("GPS updated");
    } catch {
      Alert.alert("GPS error", "GPS တည်နေရာကို update မလုပ်နိုင်ပါ။");
    }
  }

  function beginTrip() {
    setRoute([]);
    setActiveTrip(true);
    setTripStarted(new Date().toLocaleString());
    setGpsStatus("Trip started · GPS pending");
    startGPS();
  }

  function finishTrip() {
    const record = {
      id: String(Date.now()), driver: driverName, carNumber,
      pickup, destination: destination || "Destination not set",
      startTime: tripStarted || new Date().toLocaleString(),
      endTime: new Date().toLocaleString(),
      distanceKm: Number(distance) || 0, baseFare: Number(baseFare) || 0,
      ratePerKm: Number(rate) || 0, total, route, status: "Completed"
    };
    setHistory(old => [record, ...old]);
    setActiveTrip(false);
    setGpsStatus("Trip saved");
    Alert.alert("Trip saved", `စုစုပေါင်း ${money(total)} MMK`);
  }

  function login() {
    if (!driver.trim() || !password.trim()) {
      Alert.alert("Login", "Driver ID နှင့် Password ဖြည့်ပါ။");
      return;
    }
    // Demo login only. Replace with a secure backend authentication service before production.
    setDriverName(driver.trim());
    setLoggedIn(true);
    setScreen("home");
  }

  if (!loggedIn) {
    return <SafeAreaView style={s.safe}>
      <StatusBar barStyle="light-content" backgroundColor="#080E19" />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={s.loginWrap}>
        <View style={s.brandMark}><Text style={s.brandIcon}>N</Text></View>
        <Text style={s.brand}>NIGHTCAB</Text>
        <Text style={s.subBrand}>DRIVER PORTAL</Text>
        <View style={s.loginCard}>
          <Text style={s.loginTitle}>Welcome back</Text>
          <Text style={s.loginHint}>Sign in to manage your trips</Text>
          <Field label="DRIVER ID / NAME" value={driver} onChangeText={setDriver} placeholder="Enter driver ID" />
          <Field label="PASSWORD" value={password} onChangeText={setPassword} placeholder="Enter password" />
          <Action title="SIGN IN" onPress={login} />
          <Text style={s.demoNote}>Demo login · Any non-empty ID and password</Text>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>;
  }

  return <SafeAreaView style={s.safe}>
    <StatusBar barStyle="light-content" backgroundColor="#080E19" />
    <View style={s.topbar}>
      <View><Text style={s.brandSmall}>NIGHTCAB</Text><Text style={s.screenTitle}>
        {screen === "home" ? "Dashboard" : screen === "map" ? "GPS Tracking" : screen === "history" ? "Trip History" : screen === "fare" ? "Fare Calculator" : "Settings"}
      </Text></View>
      <View style={s.online}><View style={s.onlineDot}/><Text style={s.onlineText}>DRIVER</Text></View>
    </View>

    <ScrollView contentContainerStyle={s.content}>
      {screen === "home" && <>
        <View style={s.welcome}><Text style={s.welcomeSmall}>GOOD DAY,</Text><Text style={s.welcomeName}>{driverName}</Text>
          <Text style={s.welcomeCar}>Vehicle · {carNumber}</Text></View>
        <View style={s.heroCard}>
          <Text style={s.heroLabel}>ESTIMATED FARE</Text>
          <Text style={s.heroAmount}>{money(total)} <Text style={s.currency}>MMK</Text></Text>
          <Text style={s.heroFoot}>{distance || "0"} km × {money(rate)} MMK + base fare</Text>
          <Action title={activeTrip ? "FINISH & SAVE TRIP" : "START NEW TRIP"} onPress={activeTrip ? finishTrip : beginTrip}/>
        </View>
        <View style={s.quickGrid}>
          <Pressable style={s.quickCard} onPress={() => setScreen("map")}><Text style={s.quickIcon}>⌖</Text><Text style={s.quickTitle}>GPS Map</Text><Text style={s.quickHint}>Track location</Text></Pressable>
          <Pressable style={s.quickCard} onPress={() => setScreen("history")}><Text style={s.quickIcon}>▤</Text><Text style={s.quickTitle}>Trip History</Text><Text style={s.quickHint}>{history.length} saved trips</Text></Pressable>
          <Pressable style={s.quickCard} onPress={() => setScreen("fare")}><Text style={s.quickIcon}>៛</Text><Text style={s.quickTitle}>Fare Calculator</Text><Text style={s.quickHint}>Calculate fare</Text></Pressable>
          <Pressable style={s.quickCard} onPress={() => setScreen("settings")}><Text style={s.quickIcon}>⚙</Text><Text style={s.quickTitle}>Driver Settings</Text><Text style={s.quickHint}>Profile & vehicle</Text></Pressable>
        </View>
        <Section title="LATEST TRIP">
          {history.length ? <View><Text style={s.itemMain}>{history[0].pickup} → {history[0].destination}</Text><Text style={s.muted}>{history[0].endTime}</Text><Text style={s.amountSmall}>{money(history[0].total)} MMK</Text></View>
          : <Text style={s.muted}>No trips saved yet. Start a trip to create your first record.</Text>}
        </Section>
      </>}

      {screen === "map" && <>
        <Section title="LIVE LOCATION">
          <View style={s.gpsLine}><View style={[s.onlineDot, {backgroundColor: gpsStatus.includes("GPS") ? "#2BD6A4" : "#EAA64B"}]}/><Text style={s.gpsText}>{gpsStatus}</Text></View>
          <Action title="GET CURRENT GPS LOCATION" onPress={startGPS}/>
          {activeTrip && <Action title="UPDATE GPS POINT" secondary onPress={addGPSPoint}/>}
          {coords && <Text style={s.coords}>{coords.latitude.toFixed(6)}, {coords.longitude.toFixed(6)}</Text>}
        </Section>
        <Section title="MAP VIEW">
          {coords ? <MapView style={s.map} region={{...coords, latitudeDelta: 0.025, longitudeDelta: 0.025}}>
            {route.length > 1 && <Polyline coordinates={route} strokeColor="#27D5AA" strokeWidth={5}/>}
            <Marker coordinate={coords} title="Current location"/>
          </MapView> : <View style={s.mapPlaceholder}><Text style={s.mapGlyph}>⌖</Text><Text style={s.muted}>Tap “Get Current GPS Location” to show your position on the map.</Text></View>}
        </Section>
        <Section title="TRIP DETAILS">
          <Field label="PICKUP / START" value={pickup} onChangeText={setPickup}/>
          <Field label="DESTINATION" value={destination} onChangeText={setDestination} placeholder="Enter destination"/>
          <Field label="DISTANCE (KM)" value={distance} onChangeText={setDistance} keyboardType="decimal-pad"/>
          <Text style={s.muted}>GPS points are collected when you tap Update GPS Point. Continuous background tracking is not enabled in this prototype.</Text>
        </Section>
        {activeTrip ? <Action title="FINISH & SAVE TRIP" onPress={finishTrip}/> : <Action title="START TRIP" onPress={beginTrip}/>}
      </>}

      {screen === "fare" && <>
        <View style={s.heroCard}><Text style={s.heroLabel}>TOTAL FARE</Text><Text style={s.heroAmount}>{money(total)} <Text style={s.currency}>MMK</Text></Text><Text style={s.heroFoot}>Calculated automatically</Text></View>
        <Section title="FARE INPUTS">
          <Field label="DISTANCE (KM)" value={distance} onChangeText={setDistance} keyboardType="decimal-pad"/>
          <Field label="BASE FARE (MMK)" value={baseFare} onChangeText={setBaseFare} keyboardType="numeric"/>
          <Field label="PRICE PER KM (MMK)" value={rate} onChangeText={setRate} keyboardType="numeric"/>
          <View style={s.breakdown}><Text style={s.breakLabel}>Base fare</Text><Text style={s.breakValue}>{money(baseFare)} MMK</Text></View>
          <View style={s.breakdown}><Text style={s.breakLabel}>Distance fare</Text><Text style={s.breakValue}>{money((Number(distance)||0)*(Number(rate)||0))} MMK</Text></View>
          <View style={s.breakdownTotal}><Text style={s.breakTotalLabel}>TOTAL</Text><Text style={s.breakTotalValue}>{money(total)} MMK</Text></View>
        </Section>
      </>}

      {screen === "history" && <>
        <Section title={`SAVED TRIPS · ${history.length}`}>
          {history.length === 0 ? <Text style={s.muted}>No trip history yet.</Text> : history.map((t) =>
            <View key={t.id} style={s.historyItem}>
              <View style={s.historyTop}><Text style={s.itemMain}>{t.distanceKm} km trip</Text><Text style={s.amountSmall}>{money(t.total)} MMK</Text></View>
              <Text style={s.muted}>{t.pickup} → {t.destination}</Text>
              <Text style={s.historyMeta}>{t.endTime} · {t.carNumber}</Text>
            </View>
          )}
        </Section>
      </>}

      {screen === "settings" && <>
        <Section title="DRIVER PROFILE">
          <Field label="DRIVER NAME" value={driverName} onChangeText={setDriverName}/>
          <Field label="VEHICLE / PLATE NUMBER" value={carNumber} onChangeText={setCarNumber}/>
          <Text style={s.muted}>Changes are saved automatically on this device.</Text>
          <Action title="SAVE PROFILE" onPress={() => { AsyncStorage.setItem(STORE_KEY, JSON.stringify({history, driverName, carNumber})); Alert.alert("Saved", "Driver and vehicle details saved."); }}/>
        </Section>
        <Section title="ACCOUNT">
          <Text style={s.muted}>Signed in as {driverName}. This prototype uses local demo login and does not verify credentials with a server.</Text>
          <Action title="SIGN OUT" danger onPress={() => {setLoggedIn(false); setPassword(""); setDriver("");}}/>
        </Section>
      </>}
    </ScrollView>

    <View style={s.nav}>
      {[
        ["home","⌂","HOME"],["map","⌖","GPS"],["history","▤","TRIPS"],["fare","៛","FARE"],["settings","⚙","MORE"]
      ].map(([key, icon, label]) => <Pressable key={key} style={s.navItem} onPress={() => setScreen(key)}>
        <Text style={[s.navIcon, screen === key && s.navActive]}>{icon}</Text>
        <Text style={[s.navLabel, screen === key && s.navActive]}>{label}</Text>
      </Pressable>)}
    </View>
  </SafeAreaView>;
}

const s = StyleSheet.create({
  safe:{flex:1,backgroundColor:"#080E19"},
  content:{padding:16,paddingBottom:30},
  topbar:{backgroundColor:"#0C1423",paddingHorizontal:20,paddingTop:12,paddingBottom:16,flexDirection:"row",alignItems:"center",justifyContent:"space-between",borderBottomWidth:1,borderBottomColor:"#1B2A40"},
  brandSmall:{color:"#28D5AC",fontSize:10,fontWeight:"900",letterSpacing:3},
  screenTitle:{color:"#F4F7FC",fontSize:22,fontWeight:"800",marginTop:4},
  online:{flexDirection:"row",alignItems:"center",backgroundColor:"#142D2C",paddingHorizontal:10,paddingVertical:7,borderRadius:20},
  onlineDot:{width:7,height:7,borderRadius:5,backgroundColor:"#2BD6A4",marginRight:7},
  onlineText:{fontSize:9,color:"#61E5C2",fontWeight:"900",letterSpacing:1},
  welcome:{paddingVertical:16},
  welcomeSmall:{color:"#8190A8",fontSize:10,letterSpacing:2,fontWeight:"800"},
  welcomeName:{color:"#F5F7FB",fontSize:25,fontWeight:"900",marginTop:4},
  welcomeCar:{color:"#8290A6",fontSize:12,marginTop:4},
  heroCard:{backgroundColor:"#122B32",borderWidth:1,borderColor:"#1E4A4A",padding:20,borderRadius:20,marginBottom:15},
  heroLabel:{color:"#78BDB0",fontSize:10,fontWeight:"900",letterSpacing:2},
  heroAmount:{color:"#FFFFFF",fontSize:34,fontWeight:"900",marginTop:8},
  currency:{fontSize:13,color:"#8BCFC1"},
  heroFoot:{color:"#8BAFA9",fontSize:11,marginTop:4,marginBottom:17},
  action:{backgroundColor:"#25CDA5",paddingVertical:14,paddingHorizontal:15,borderRadius:12,alignItems:"center",marginTop:12},
  actionText:{color:"#071B1A",fontSize:11,fontWeight:"900",letterSpacing:1},
  secondary:{backgroundColor:"#1A2B40",borderWidth:1,borderColor:"#2A405B"},
  secondaryText:{color:"#D8E3F3"},
  danger:{backgroundColor:"#5A2630"},
  quickGrid:{flexDirection:"row",flexWrap:"wrap",gap:10,marginBottom:5},
  quickCard:{width:"48%",backgroundColor:"#111C2D",borderWidth:1,borderColor:"#1E2D43",borderRadius:16,padding:15,minHeight:112},
  quickIcon:{color:"#2BD5AD",fontSize:22,fontWeight:"800"},
  quickTitle:{color:"#F1F4F9",fontSize:13,fontWeight:"800",marginTop:8},
  quickHint:{color:"#8290A6",fontSize:10,marginTop:4},
  card:{backgroundColor:"#111B2B",borderWidth:1,borderColor:"#1C2A40",padding:16,borderRadius:17,marginTop:14},
  sectionTitle:{color:"#8D9AB0",fontSize:10,fontWeight:"900",letterSpacing:1.6,marginBottom:14},
  muted:{color:"#8190A6",fontSize:11,lineHeight:17},
  itemMain:{color:"#F1F4F9",fontSize:13,fontWeight:"800"},
  amountSmall:{color:"#32D8B0",fontSize:13,fontWeight:"900",marginTop:5},
  fieldWrap:{marginBottom:13},
  fieldLabel:{color:"#8C9AB0",fontSize:9,fontWeight:"900",letterSpacing:1.2,marginBottom:7},
  input:{backgroundColor:"#0A1321",borderWidth:1,borderColor:"#26364D",borderRadius:10,color:"#F4F7FB",paddingHorizontal:12,paddingVertical:12,fontSize:13},
  gpsLine:{flexDirection:"row",alignItems:"center",marginBottom:8},
  gpsText:{color:"#C8D2E0",fontSize:12},
  coords:{color:"#7D8DA5",fontSize:10,marginTop:10},
  map:{height:260,borderRadius:12},
  mapPlaceholder:{height:180,backgroundColor:"#0A1321",borderRadius:12,alignItems:"center",justifyContent:"center",padding:20},
  mapGlyph:{fontSize:35,color:"#2BD5AD",marginBottom:10},
  breakdown:{flexDirection:"row",justifyContent:"space-between",paddingVertical:11,borderBottomWidth:1,borderBottomColor:"#233148"},
  breakLabel:{color:"#91A0B5",fontSize:12},
  breakValue:{color:"#E5EBF4",fontSize:12,fontWeight:"700"},
  breakdownTotal:{flexDirection:"row",justifyContent:"space-between",paddingTop:16},
  breakTotalLabel:{color:"#2BD5AD",fontSize:12,fontWeight:"900"},
  breakTotalValue:{color:"#2BD5AD",fontSize:17,fontWeight:"900"},
  historyItem:{paddingVertical:14,borderBottomWidth:1,borderBottomColor:"#233148"},
  historyTop:{flexDirection:"row",justifyContent:"space-between",alignItems:"center"},
  historyMeta:{color:"#687991",fontSize:10,marginTop:6},
  nav:{flexDirection:"row",backgroundColor:"#0C1423",borderTopWidth:1,borderTopColor:"#1D2B40",paddingTop:10,paddingBottom:8,justifyContent:"space-around"},
  navItem:{alignItems:"center",flex:1},
  navIcon:{color:"#73839B",fontSize:19},
  navLabel:{color:"#73839B",fontSize:8,fontWeight:"900",letterSpacing:.5,marginTop:4},
  navActive:{color:"#2BD5AD"},
  loginWrap:{flex:1,justifyContent:"center",padding:24},
  brandMark:{width:58,height:58,borderRadius:18,backgroundColor:"#163B3B",alignItems:"center",justifyContent:"center",alignSelf:"center",borderWidth:1,borderColor:"#2BD5AD"},
  brandIcon:{color:"#2BD5AD",fontSize:30,fontWeight:"900"},
  brand:{color:"#F4F7FB",fontSize:25,fontWeight:"900",letterSpacing:4,textAlign:"center",marginTop:16},
  subBrand:{color:"#6E819D",fontSize:9,fontWeight:"900",letterSpacing:3,textAlign:"center",marginTop:6,marginBottom:28},
  loginCard:{backgroundColor:"#111B2B",borderWidth:1,borderColor:"#23334A",borderRadius:20,padding:20},
  loginTitle:{color:"#F4F7FB",fontSize:22,fontWeight:"900"},
  loginHint:{color:"#8391A7",fontSize:11,marginTop:5,marginBottom:22},
  demoNote:{color:"#71819A",fontSize:10,textAlign:"center",marginTop:15}
});
