import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  SafeAreaView, ScrollView, View, Text, TextInput, Pressable, Switch, Image,
  StyleSheet, StatusBar, Alert, KeyboardAvoidingView, Platform, Vibration
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import * as DocumentPicker from "expo-document-picker";
import * as Notifications from "expo-notifications";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { captureRef } from "react-native-view-shot";
import { File, Directory, Paths } from "expo-file-system";

import { WebView } from "react-native-webview";
import NativeOfflineMap from "./NativeOfflineMap";
import { supabase } from "./supabase";

const STORE_KEY = "nightcab_v1";
const PROFILE_CACHE_KEY = "fast_taxi_profile_cache_v1";

async function updatePickupName(point, setPickup) {
  try {
    const results = await Location.reverseGeocodeAsync({
      latitude: point.latitude,
      longitude: point.longitude
    });
    const address = results?.[0];
    const parts = [
      address?.street,
      address?.district,
      address?.subregion,
      address?.city,
      address?.region
    ].filter(Boolean);
    const uniqueParts = [...new Set(parts)];
    setPickup(uniqueParts.length ? uniqueParts.join(", ") : "လက်ရှိတည်နေရာ");
  } catch (error) {
    setPickup("လက်ရှိတည်နေရာ");
  }
}

const money = (n) => Math.max(0, Math.round(Number(n) || 0)).toLocaleString("en-US");

const getTimeSurcharge = (date) => {
  const hour = date.getHours();
  if (hour >= 4 && hour < 5) return 3000;
  if (hour >= 5 && hour < 6) return 2000;
  if (hour >= 20 && hour < 21) return 1000;
  if (hour >= 21 && hour < 22) return 3000;
  if (hour >= 22 && hour < 24) return 4000;
  if (hour >= 0 && hour < 4) return 4000;
  return 0;
};

const getTimeLabel = (date) => {
  const hour = date.getHours();
  if (hour >= 4 && hour < 5) return "🌅 မနက် ၄:၀၀ – ၅:၀၀";
  if (hour >= 5 && hour < 6) return "🌄 မနက် ၅:၀၀ – ၆:၀၀";
  if (hour >= 20 && hour < 21) return "🌙 ည ၈:၀၀ – ၉:၀၀";
  if (hour >= 21 && hour < 22) return "🌙 ည ၉:၀၀ – ၁၀:၀၀";
  if (hour >= 22 && hour < 23) return "🌙 ည ၁၀:၀၀ – ၁၁:၀၀";
  if (hour >= 23 || hour < 4) return "🌃 ည ၁၁:၀၀ – မနက် ၄:၀၀";
  return "☀️ အပိုကြေးမရှိသောအချိန်";
};


const distanceBetweenKm = (a, b) => {
  const rad = x => x * Math.PI / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) *
    Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
};

const initialTrip = {
  driver: "ယာဉ်မောင်း", carNumber: "7J / 2291",
  pickup: "Yangon, Myanmar", destination: "Yangon, Myanmar",
  startTime: new Date().toLocaleString(), endTime: "",
  distanceKm: "11.69", baseFare: "5000", ratePerKm: "1000",
  speed: "--", total: 16690, status: "Completed"
};

function Field({ label, value, onChangeText, keyboardType = "default", placeholder, secureTextEntry = false, autoCapitalize = "sentences" }) {
  return <View style={s.fieldWrap}>
    <Text style={s.fieldLabel}>{label}</Text>
    <TextInput value={value} onChangeText={onChangeText} keyboardType={keyboardType}
      placeholder={placeholder} placeholderTextColor="#68758B"
      secureTextEntry={secureTextEntry} autoCapitalize={autoCapitalize}
      style={s.input} />
  </View>;
}
let fastTaxiButtonVibrationEnabled = true;

function fastTaxiVibrate(type = "tap") {
  if (!fastTaxiButtonVibrationEnabled) return;

  const patterns = {
    tap: 20,
    success: [0, 50, 80, 50],
    error: [0, 120, 70, 120]
  };

  Vibration.vibrate(patterns[type] || patterns.tap);
}

function Action({ title, onPress, secondary = false, danger = false }) {
  const handlePress = () => {
    fastTaxiVibrate("tap");
    if (onPress) onPress();
  };

  return <Pressable onPress={handlePress} style={[s.action, secondary && s.secondary, danger && s.danger]}>
    <Text style={[s.actionText, secondary && s.secondaryText]}>{title}</Text>
  </Pressable>;
}

function Section({ title, children }) {
  return <View style={s.card}><Text style={s.sectionTitle}>{title}</Text>{children}</View>;
}

export default function App() {
  const [loggedIn, setLoggedIn] = useState(false);
  const [userRole, setUserRole] = useState("driver");
  const [driver, setDriver] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [notifyNewRide, setNotifyNewRide] = useState(true);
  const [notifyPayment, setNotifyPayment] = useState(true);
  const [notifyAnnouncement, setNotifyAnnouncement] = useState(true);
  const [notifySound, setNotifySound] = useState(true);
  const [notifyVibration, setNotifyVibration] = useState(true);
  useEffect(() => {
    fastTaxiButtonVibrationEnabled = notifyVibration;
  }, [notifyVibration]);

  const [supportCategory, setSupportCategory] = useState("အထွေထွေ အကူအညီ");
  const [supportMessage, setSupportMessage] = useState("");
  const [supportSending, setSupportSending] = useState(false);
  const [mySupportRequests, setMySupportRequests] = useState([]);
  const [mySupportLoading, setMySupportLoading] = useState(false);

  const [adminSupportRequests, setAdminSupportRequests] = useState([]);
  const [adminSupportLoading, setAdminSupportLoading] = useState(false);
  const [adminReplyDrafts, setAdminReplyDrafts] = useState({});

  const [driverGroupName, setDriverGroupName] = useState("");
  const [driverGroupDescription, setDriverGroupDescription] = useState("");
  const [driverGroups, setDriverGroups] = useState([]);
  const [groupDrivers, setGroupDrivers] = useState([]);
  const [groupMembers, setGroupMembers] = useState([]);
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [editGroupName, setEditGroupName] = useState("");
  const [editGroupDescription, setEditGroupDescription] = useState("");
  const [driverGroupsLoading, setDriverGroupsLoading] = useState(false);


  const [authMode, setAuthMode] = useState("login");
  const [driverName, setDriverName] = useState("ယာဉ်မောင်း");
  const [carNumber, setCarNumber] = useState("");
  const [profilePhone, setProfilePhone] = useState("");
  const [profileNrc, setProfileNrc] = useState("");
  const [profileAddress, setProfileAddress] = useState("");
  const [carType, setCarType] = useState("");
  const [carModel, setCarModel] = useState("");
  const [carColor, setCarColor] = useState("");
  const [licenseNumber, setLicenseNumber] = useState("");
  const [profilePhotoUrl, setProfilePhotoUrl] = useState("");
  const [odoStart, setOdoStart] = useState(0);
  const [screen, setScreen] = useState("home");
  const [moreMenuVisible, setMoreMenuVisible] = useState(false);
  const [history, setHistory] = useState([]);
  const [selectedTrip, setSelectedTrip] = useState(null);
  const [distance, setDistance] = useState("0");
  const [currentSpeed, setCurrentSpeed] = useState(0);
  const [baseFare, setBaseFare] = useState("5000");
  const [rate, setRate] = useState("1000");
  const [minBaseFare, setMinBaseFare] = useState("0");
  const [maxBaseFare, setMaxBaseFare] = useState("50000");
  const [minRate, setMinRate] = useState("0");
  const [maxRate, setMaxRate] = useState("10000");
  const [pickup, setPickup] = useState("လက်ရှိတည်နေရာ");
  const [destination, setDestination] = useState("");
  const [stops, setStops] = useState([]);
  const [coords, setCoords] = useState(null);
  const mapWebViewRef = useRef(null);
  const mapCaptureRef = useRef(null);
  const receiptMapReadyRef = useRef(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapLoadError, setMapLoadError] = useState(false);
  const [mapReloadKey, setMapReloadKey] = useState(0);
  const [showNativeMapTest, setShowNativeMapTest] = useState(false);
  const [offlineMapPath, setOfflineMapPath] = useState("");
  const [offlineMapStatus, setOfflineMapStatus] = useState("Offline Map မထည့်ရသေးပါ");

  const [route, setRoute] = useState([]);
  const [gpsStatus, setGpsStatus] = useState("GPS မစတင်ရသေးပါ");
  const [activeTrip, setActiveTrip] = useState(false);
  const [tripStarted, setTripStarted] = useState("");
  const lastGpsPoint = useRef(null);
  const lastGpsTimestamp = useRef(null);
  const pendingDistanceKm = useRef(0);
  const movingReadings = useRef(0);
  const gpsPoorReadings = useRef(0);
  const gpsGoodReadings = useRef(0);


  async function importOfflineMap() {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "*/*",
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (result.canceled || !result.assets?.length) return;

      const asset = result.assets[0];
      if (!asset.name?.toLowerCase().endsWith(".mbtiles")) {
        Alert.alert("ဖိုင်အမျိုးအစား မမှန်ပါ", "myanmar-shortbread.mbtiles ဖိုင်ကို ရွေးပါ။");
        return;
      }

      if (asset.size && asset.size < 700 * 1024 * 1024) {
        Alert.alert("ဖိုင်အရွယ်အစား မမှန်ပါ", "Myanmar Offline Map ဖိုင်အပြည့်ကို ရွေးပါ။");
        return;
      }

      setOfflineMapStatus("Offline Map ဖိုင် ကူးယူနေပါသည်...");
      const source = new File(asset.uri);
      const destination = new File(
        Paths.document,
        `myanmar-shortbread-${Date.now()}.mbtiles`
      );

      source.copy(destination);

      const copiedSize = destination.size || 0;
      const expectedSize = asset.size || (700 * 1024 * 1024);

      if (!destination.exists || copiedSize < expectedSize * 0.99) {
        throw new Error(
          `Offline Map ဖိုင် မပြည့်စုံပါ။ ကူးယူထားသောဖိုင်: ${copiedSize} bytes`
        );
      }

      console.log("Fast Taxi Offline Map copied:", {
        uri: destination.uri,
        size: copiedSize,
      });

      await AsyncStorage.setItem("fast_taxi_offline_map_path", destination.uri);
      setOfflineMapPath(destination.uri);
      setShowNativeMapTest(true);
      setOfflineMapStatus("Offline Map ဖိုင် App ထဲ သိမ်းပြီးပါပြီ");
      Alert.alert("အောင်မြင်ပါပြီ", "Myanmar Offline Map ဖိုင်ကို App ထဲ သိမ်းပြီးပါပြီ။");
    } catch (error) {
      console.warn("Fast Taxi Offline Map Import:", error);
      setOfflineMapStatus("ဖိုင်ကူးယူမှု မအောင်မြင်ပါ");
      Alert.alert("Import မအောင်မြင်ပါ", String(error?.message || error));
    }
  }

  useEffect(() => {
    let alive = true;

    (async () => {
      try {
        let sessionResult;
        let sessionTimer;
        try {
          sessionResult = await Promise.race([
            supabase.auth.getSession(),
            new Promise(resolve => {
              sessionTimer = setTimeout(() => resolve({ offlineTimeout: true }), 4000);
            })
          ]);
        } finally {
          if (sessionTimer) clearTimeout(sessionTimer);
        }

        if (sessionResult?.offlineTimeout) {
          const raw = await AsyncStorage.getItem(PROFILE_CACHE_KEY);
          const offlineCache = raw ? JSON.parse(raw) : null;

          if (offlineCache?.userId && offlineCache?.email && offlineCache?.profile) {
            const profile = offlineCache.profile;
            const pricing = offlineCache.pricing || null;

            setDriver(offlineCache.email);
            setUserRole(profile.role || "driver");
            setDriverName(profile.driver_name || "ယာဉ်မောင်း");
            setCarNumber(profile.car_number || "");
            setProfilePhone(profile.phone || "");
            setCarType(profile.car_type || "");
            setCarModel(profile.car_model || "");
            setCarColor(profile.car_color || "");
            setLicenseNumber(profile.license_number || "");
            setProfilePhotoUrl(profile.profile_photo_url || "");

            if (pricing) {
              setBaseFare(String(pricing.base_fare ?? 5000));
              setRate(String(pricing.rate_per_km ?? 1000));
              setMinBaseFare(String(pricing.min_base_fare ?? 0));
              setMaxBaseFare(String(pricing.max_base_fare ?? 50000));
              setMinRate(String(pricing.min_rate_per_km ?? 0));
              setMaxRate(String(pricing.max_rate_per_km ?? 10000));
            }
            if (profile.custom_base_fare != null) setBaseFare(String(profile.custom_base_fare));
            if (profile.custom_rate_per_km != null) setRate(String(profile.custom_rate_per_km));

            setLoggedIn(true);
            setScreen("home");
            console.log("Offline mode: cached driver session");
          }
          return;
        }

        const { data, error } = sessionResult;
        if (error) throw error;

        const user = data.session?.user;
        if (!user || !alive) return;

        let cached = null;
        try {
          const raw = await AsyncStorage.getItem(PROFILE_CACHE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed.userId === user.id) cached = parsed;
          }
        } catch {}

        const profile = cached?.profile || {};
        const pricing = cached?.pricing || null;

        setDriver(user.email || "");
        setUserRole(profile.role || "driver");
        setDriverName(profile.driver_name || user.user_metadata?.driver_name || "ယာဉ်မောင်း");
        setCarNumber(profile.car_number || user.user_metadata?.car_number || "");
        setProfilePhone(profile.phone || "");
        setCarType(profile.car_type || "");
        setCarModel(profile.car_model || "");
        setCarColor(profile.car_color || "");
        setLicenseNumber(profile.license_number || "");
        setProfilePhotoUrl(profile.profile_photo_url || "");

        if (pricing) {
          setBaseFare(String(pricing.base_fare ?? 5000));
          setRate(String(pricing.rate_per_km ?? 1000));
          setMinBaseFare(String(pricing.min_base_fare ?? 0));
          setMaxBaseFare(String(pricing.max_base_fare ?? 50000));
          setMinRate(String(pricing.min_rate_per_km ?? 0));
          setMaxRate(String(pricing.max_rate_per_km ?? 10000));
        }
        if (profile.custom_base_fare != null) setBaseFare(String(profile.custom_base_fare));
        if (profile.custom_rate_per_km != null) setRate(String(profile.custom_rate_per_km));

        // ယခင် Login Session ရှိလျှင် Server မစောင့်ဘဲ Home ဖွင့်မည်။
        setLoggedIn(true);
        setScreen("home");

        // Internet ရှိလျှင် နောက်ကွယ်မှ Profile နှင့် Pricing အသစ်ပြန်ယူမည်။
        try {
          const { data: freshProfile, error: profileError } = await supabase
            .from("driver_profiles")
            .select("car_number, role, custom_base_fare, custom_rate_per_km, driver_name, phone, car_type, car_model, car_color, license_number, profile_photo_url")
            .eq("user_id", user.id)
            .maybeSingle();

          if (profileError) throw profileError;

          const { data: freshPricing, error: pricingError } = await supabase
            .from("taxi_pricing")
            .select("base_fare, rate_per_km, min_base_fare, max_base_fare, min_rate_per_km, max_rate_per_km")
            .order("id", { ascending: true })
            .limit(1)
            .maybeSingle();

          if (pricingError) throw pricingError;
          if (!alive) return;

          const savedProfile = freshProfile || {};
          const savedPricing = freshPricing || pricing;

          setUserRole(savedProfile.role || "driver");
          setDriverName(savedProfile.driver_name || user.user_metadata?.driver_name || "ယာဉ်မောင်း");
          setCarNumber(savedProfile.car_number || user.user_metadata?.car_number || "");
          setProfilePhone(savedProfile.phone || "");
          setCarType(savedProfile.car_type || "");
          setCarModel(savedProfile.car_model || "");
          setCarColor(savedProfile.car_color || "");
          setLicenseNumber(savedProfile.license_number || "");
          setProfilePhotoUrl(savedProfile.profile_photo_url || "");

          if (savedPricing) {
            setBaseFare(String(savedPricing.base_fare ?? 5000));
            setRate(String(savedPricing.rate_per_km ?? 1000));
            setMinBaseFare(String(savedPricing.min_base_fare ?? 0));
            setMaxBaseFare(String(savedPricing.max_base_fare ?? 50000));
            setMinRate(String(savedPricing.min_rate_per_km ?? 0));
            setMaxRate(String(savedPricing.max_rate_per_km ?? 10000));
          }
          if (savedProfile.custom_base_fare != null) setBaseFare(String(savedProfile.custom_base_fare));
          if (savedProfile.custom_rate_per_km != null) setRate(String(savedProfile.custom_rate_per_km));

          const safeProfile = {
            car_number: savedProfile.car_number || "",
            role: savedProfile.role || "driver",
            custom_base_fare: savedProfile.custom_base_fare ?? null,
            custom_rate_per_km: savedProfile.custom_rate_per_km ?? null,
            driver_name: savedProfile.driver_name || "",
            phone: savedProfile.phone || "",
            car_type: savedProfile.car_type || "",
            car_model: savedProfile.car_model || "",
            car_color: savedProfile.car_color || "",
            license_number: savedProfile.license_number || "",
            profile_photo_url: savedProfile.profile_photo_url || ""
          };

          await AsyncStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify({
            userId: user.id,
            email: user.email || "",
            profile: safeProfile,
            pricing: savedPricing
          }));
        } catch (syncError) {
          console.log("Offline profile cache:", syncError.message);
        }
      } catch (e) {
        console.log("Session restore:", e.message);

        // Session refresh မအောင်မြင်ပါက ယခင် Login Cache ကို စမ်းသုံးမည်။
        try {
          const raw = await AsyncStorage.getItem(PROFILE_CACHE_KEY);
          const offlineCache = raw ? JSON.parse(raw) : null;

          if (alive && offlineCache?.userId && offlineCache?.email && offlineCache?.profile) {
            const profile = offlineCache.profile;
            const pricing = offlineCache.pricing || null;

            setDriver(offlineCache.email);
            setUserRole(profile.role || "driver");
            setDriverName(profile.driver_name || "ယာဉ်မောင်း");
            setCarNumber(profile.car_number || "");
            setProfilePhone(profile.phone || "");
            setCarType(profile.car_type || "");
            setCarModel(profile.car_model || "");
            setCarColor(profile.car_color || "");
            setLicenseNumber(profile.license_number || "");
            setProfilePhotoUrl(profile.profile_photo_url || "");

            if (pricing) {
              setBaseFare(String(pricing.base_fare ?? 5000));
              setRate(String(pricing.rate_per_km ?? 1000));
              setMinBaseFare(String(pricing.min_base_fare ?? 0));
              setMaxBaseFare(String(pricing.max_base_fare ?? 50000));
              setMinRate(String(pricing.min_rate_per_km ?? 0));
              setMaxRate(String(pricing.max_rate_per_km ?? 10000));
            }
            if (profile.custom_base_fare != null) setBaseFare(String(profile.custom_base_fare));
            if (profile.custom_rate_per_km != null) setRate(String(profile.custom_rate_per_km));

            setLoggedIn(true);
            setScreen("home");
            console.log("Offline mode: restored cached driver after session error");
          }
        } catch (cacheError) {
          console.log("Offline cache restore:", cacheError.message);
        }
      }
    })();

    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem("fast_taxi_offline_map_path")
      .then(async path => {
        if (!alive || !path) return;
        try {
          const savedMapFile = new File(path);
          if (savedMapFile.exists && (savedMapFile.size || 0) >= 700 * 1024 * 1024) {
            if (!alive) return;
            setOfflineMapPath(path);
            setShowNativeMapTest(true);
            setOfflineMapStatus("Offline Map ဖိုင် App ထဲ သိမ်းထားပြီးပါပြီ");
          } else {
            await AsyncStorage.removeItem("fast_taxi_offline_map_path");
            if (!alive) return;
            setOfflineMapStatus("Offline Map ဖိုင် မတွေ့ပါ။ ပြန်ထည့်ပေးပါ။");
          }
        } catch (error) {
          console.warn("Offline Map file check:", error);
          if (alive) setOfflineMapStatus("Offline Map ဖိုင် စစ်ဆေးမရပါ။ ပြန်ထည့်ပေးပါ။");
        }
      })
      .catch(error => console.warn("Offline Map restore:", error));
    return () => { alive = false; };
  }, []);


  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem("fast_taxi_notification_settings");
        if (!raw) return;
        const saved = JSON.parse(raw);
        if (typeof saved.notifyNewRide === "boolean") setNotifyNewRide(saved.notifyNewRide);
        if (typeof saved.notifyPayment === "boolean") setNotifyPayment(saved.notifyPayment);
        if (typeof saved.notifyAnnouncement === "boolean") setNotifyAnnouncement(saved.notifyAnnouncement);
        if (typeof saved.notifySound === "boolean") setNotifySound(saved.notifySound);
        if (typeof saved.notifyVibration === "boolean") setNotifyVibration(saved.notifyVibration);
      } catch (e) {
        console.log("Notification settings load:", e.message);
      }
    })();
  }, []);

  async function saveNotificationSettings() {
    try {
      if (Platform.OS === "android") {
        await Notifications.setNotificationChannelAsync("default", {
          name: "Fast Taxi",
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: notifyVibration ? [0, 250, 250, 250] : [],
          sound: notifySound ? "default" : null,
        });
      }

      const permission = await Notifications.getPermissionsAsync();
      let status = permission.status;
      if (status !== "granted") {
        const requested = await Notifications.requestPermissionsAsync();
        status = requested.status;
      }

      await AsyncStorage.setItem("fast_taxi_notification_settings", JSON.stringify({
        notifyNewRide, notifyPayment, notifyAnnouncement, notifySound, notifyVibration
      }));

      if (status === "granted") {
        Alert.alert("သိမ်းပြီးပါပြီ", "အသိပေးချက် ဆက်တင်များ သိမ်းပြီးပါပြီ။ Notification ခွင့်ပြုချက် ရရှိထားပါသည်။");
      } else {
        Alert.alert("ဆက်တင် သိမ်းပြီးပါပြီ", "အသိပေးချက် ဆက်တင်များ သိမ်းပြီးပါပြီ။ ဖုန်း Settings ထဲတွင် Fast Taxi Notification ကို ခွင့်ပြုပေးပါ။");
      }
    } catch (e) {
      Alert.alert("သိမ်းမရပါ", e.message || "အမှားတစ်ခု ဖြစ်ပွားပါသည်။");
    }
  }

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORE_KEY);
        if (raw) {
          const saved = JSON.parse(raw);
          setHistory(saved.history || []);
          setDriverName(saved.driverName || "ယာဉ်မောင်း");
          setCarNumber(saved.carNumber && !["7J / 2291", "7J/2291"].includes(saved.carNumber.trim()) ? saved.carNumber : "");
        }
      } catch (e) {
        console.log("History restore:", e.message);
      }
    })();
  }, []);

  useEffect(() => {
    AsyncStorage.setItem(STORE_KEY, JSON.stringify({ history, driverName, carNumber })).catch(() => {});
  }, [history, driverName, carNumber]);



  // Fast Taxi WebView map effects restored
  useEffect(() => {
    if (screen !== "home") setMapReady(false);
  }, [screen]);

  useEffect(() => {
    if (showNativeMapTest || !mapReady || !coords) return;
    mapWebViewRef.current?.injectJavaScript(
      `window.updateFastTaxiLocation(${coords.latitude}, ${coords.longitude}); window.updateFastTaxiRoute(${coords.latitude}, ${coords.longitude}); true;`
    );
  }, [coords, mapReady, showNativeMapTest]);

  useEffect(() => {
    if (showNativeMapTest || !mapReady || !route.length) return;
    const replay = route.map(point =>
      `window.updateFastTaxiRoute(${point.latitude}, ${point.longitude});`
    ).join('');
    mapWebViewRef.current?.injectJavaScript(replay + ' true;');
  }, [route, mapReady, showNativeMapTest]);

  useEffect(() => {
    if (showNativeMapTest || !mapReady) return;
    mapWebViewRef.current?.injectJavaScript(
      `if (window.scheduleFastTaxiStops) { window.scheduleFastTaxiStops(${JSON.stringify(pickup)}, ${JSON.stringify(stops)}, ${JSON.stringify(destination)}, ${JSON.stringify(Number(rate) || 1000)}, ${JSON.stringify(Number(baseFare) || 5000)}); } true;`
    );
  }, [pickup, destination, stops, rate, baseFare, mapReady, showNativeMapTest]);

  useEffect(() => {
    if (showNativeMapTest || !mapReady) return;
    mapWebViewRef.current?.injectJavaScript(
      `if (window.setFastTaxiFollow) { window.setFastTaxiFollow(${activeTrip ? "true" : "false"}); } true;`
    );
  }, [activeTrip, mapReady, showNativeMapTest]);

  useEffect(() => {
    if (!activeTrip) return;

    let subscription = null;
    let cancelled = false;

    (async () => {
      try {
        const enabled = await Location.hasServicesEnabledAsync();
        if (!enabled) {
          setGpsStatus("GPS ပိတ်ထားသည်");
          Alert.alert("GPS ပိတ်ထားသည်", "ဖုန်း Settings မှ Location ကို ဖွင့်ပေးပါ။");
          setActiveTrip(false);
          return;
        }

        const permission = await Location.requestForegroundPermissionsAsync();
        if (permission.status !== "granted") {
          setGpsStatus("Location permission denied");
          Alert.alert("ခွင့်ပြုချက်လိုအပ်သည်", "Location permission ကို Allow လုပ်ပေးပါ။");
          setActiveTrip(false);
          return;
        }

        if (cancelled) return;

        setGpsStatus("GPS ခြေရာခံနေသည်...");
        subscription = await Location.watchPositionAsync({
          accuracy: Location.Accuracy.High,
          timeInterval: 2000,
          distanceInterval: 2
        }, pos => {
          if (cancelled) return;
          const accuracy = pos.coords.accuracy;
        if (accuracy == null || accuracy > 30) {
          gpsPoorReadings.current += 1;
          if (gpsPoorReadings.current >= 5) {
            gpsGoodReadings.current = 0;
            setCurrentSpeed(0);
            setGpsStatus("GPS တိကျမှုနည်းနေသည်");
          }
          return;
        }

        gpsPoorReadings.current = 0;
        gpsGoodReadings.current += 1;

        const point = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude
        };
        const gpsTimestamp = pos.timestamp || Date.now();
        const previous = lastGpsPoint.current;
        const previousTimestamp = lastGpsTimestamp.current;
        const rawSpeed = pos.coords.speed;
        const validSpeed = rawSpeed != null &&
          Number.isFinite(rawSpeed) && rawSpeed >= 0;

        setCurrentSpeed(validSpeed ? Math.round(rawSpeed * 3.6) : 0);

        if (!previous) {
          lastGpsPoint.current = point;
          lastGpsTimestamp.current = gpsTimestamp;
          updatePickupName(point, setPickup);
        } else {
          const segment = distanceBetweenKm(previous, point);
          const elapsedSeconds = previousTimestamp
            ? (gpsTimestamp - previousTimestamp) / 1000
            : 0;
          const impliedSpeed = elapsedSeconds > 0
            ? (segment / elapsedSeconds) * 3600
            : Infinity;

          if (segment > 0.5 || impliedSpeed > 120 || elapsedSeconds <= 0) {
            pendingDistanceKm.current = 0;
            movingReadings.current = 0;
            lastGpsPoint.current = point;
            lastGpsTimestamp.current = gpsTimestamp;
            setGpsStatus("GPS တည်နေရာခုန်မှုကို ပယ်ချထားသည်");
            return;
          }

          lastGpsPoint.current = point;
          lastGpsTimestamp.current = gpsTimestamp;

          const deviceSpeedEvidence =
            accuracy <= 15 &&
            validSpeed &&
            rawSpeed >= 0.8 &&
            elapsedSeconds >= 1 &&
            impliedSpeed >= 2.5 &&
            impliedSpeed <= 80;

          const gpsSpeedFallback =
            accuracy <= 15 &&
            (!validSpeed || rawSpeed <= 0.5) &&
            elapsedSeconds >= 1 &&
            impliedSpeed >= 6 &&
            impliedSpeed <= 80;

          const speedEvidence = deviceSpeedEvidence || gpsSpeedFallback;

          if (speedEvidence) {
            movingReadings.current += 1;
            pendingDistanceKm.current += segment;

            const requiredReadings = deviceSpeedEvidence ? 2 : 4;
            const requiredDistanceKm = deviceSpeedEvidence ? 0.003 : 0.012;

            if (movingReadings.current >= requiredReadings &&
                pendingDistanceKm.current >= requiredDistanceKm) {
              const confirmedDistance = pendingDistanceKm.current;
              pendingDistanceKm.current = 0;
              setDistance(old =>
                ((Number(old) || 0) + confirmedDistance).toFixed(4)
              );
            }
          } else {
            movingReadings.current = 0;
            pendingDistanceKm.current = 0;
          }
        }

        setCoords(point);
        setRoute(old => [...old, point]);
        if (gpsGoodReadings.current >= 2) {
          setGpsStatus("GPS ချိတ်ဆက်ထားသည်");
        } else {
          setGpsStatus("GPS အချက်အလက်စစ်ဆေးနေသည်...");
        }
        });
      } catch (error) {
        if (!cancelled) {
          setGpsStatus("GPS ခြေရာခံမှု အမှား");
          Alert.alert("GPS အမှား", String(error?.message || error));
        }
      }
    })();

    return () => {
      cancelled = true;
      if (subscription) subscription.remove();
    };
  }, [activeTrip]);

  const fareTime = tripStarted ? new Date(tripStarted) : null;
  const timeSurcharge = activeTrip && fareTime ? getTimeSurcharge(fareTime) : 0;
  const timeLabel = activeTrip && fareTime ? getTimeLabel(fareTime) : "ခရီးစတင်ချိန် အပိုကြေး";

  const total = useMemo(() =>
    Math.max(0, Math.round((Number(baseFare) || 0) + (Number(distance) || 0) * (Number(rate) || 0) + timeSurcharge)),
    [baseFare, distance, rate, timeSurcharge]);


  const mapHtml = useMemo(() => `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="stylesheet" href="https://unpkg.com/maplibre-gl@5.6.2/dist/maplibre-gl.css" onerror="this.onerror=null;this.href='https://cdn.jsdelivr.net/npm/maplibre-gl@5.6.2/dist/maplibre-gl.css'">
<style>
html,body,#map{height:100%;width:100%;margin:0;background:#111827}
.map-controls{position:absolute;z-index:10;top:10px;right:10px;display:flex;flex-direction:column;align-items:flex-end;gap:5px}
.map-controls button{border:0;border-radius:7px;padding:8px 11px;background:#172337;color:white;font-weight:bold;font-size:11px}
.map-controls button.active{background:#e5ad32;color:#111}
.map-type-options{display:none;flex-direction:column;gap:4px;padding:5px;background:#101827;border-radius:9px}
.map-type-options.open{display:flex}
.car-icon{font-size:30px;text-shadow:0 1px 4px #000}
.trip-pin{background:#e5ad32;color:#111;border:2px solid white;border-radius:50%;width:27px;height:27px;display:flex;align-items:center;justify-content:center;font-weight:bold;font-size:12px;box-shadow:0 2px 6px #000}
.maplibregl-popup-content{background:#172337;color:white;border-radius:8px;font-size:12px}
.maplibregl-popup-tip{border-top-color:#172337}
</style>
</head>
<body>
<div id="map"></div>
<div class="map-controls">
<button onclick="toggleMapTypeMenu()">MAP ▾</button>
<button onclick="rotateFastTaxiMap(15)">ROTATE ↻</button>
<button onclick="rotateFastTaxiMap(0)">NORTH ↑</button>
<div id="mapTypeOptions" class="map-type-options">
<button id="normal" class="active" onclick="setMapType('normal')">NORMAL</button>
<button id="satellite" onclick="setMapType('satellite')">SATELLITE</button>
<button id="hybrid" onclick="setMapType('hybrid')">HYBRID</button>
<button id="terrain" onclick="setMapType('terrain')">TERRAIN</button>
<button id="traffic" onclick="setMapType('traffic')">TRAFFIC</button>
</div>
</div>
<script>
function initializeFastTaxiMap() {
const initialPoints = ${JSON.stringify(route.map(p => [p.latitude, p.longitude]))};
const current = ${JSON.stringify(coords ? [coords.latitude, coords.longitude] : null)};
const pickupText = ${JSON.stringify(pickup)};
const destinationText = ${JSON.stringify(destination)};
const stopsText = ${JSON.stringify(stops)};
const tomtomApiKey = ${JSON.stringify(process.env.EXPO_PUBLIC_TOMTOM_API_KEY || "")};
const center = current || [16.8661,96.1951];

function emptyData(){return {type:'FeatureCollection',features:[]};}
function lineData(arr,color){
  if(!arr || arr.length<2) return emptyData();
  return {type:'Feature',properties:{color:color},geometry:{type:'LineString',coordinates:arr.map(p=>[p[1],p[0]])}};
}
const routePoints = initialPoints.slice();

const map = new maplibregl.Map({
  container:'map',
  style:'https://tiles.openfreemap.org/styles/dark',
  center:[center[1],center[0]],
  zoom:17,
  pitch:0,
  bearing:0,
  attributionControl:true,
  preserveDrawingBuffer:true
});
map.addControl(new maplibregl.NavigationControl({showCompass:true}), 'bottom-left');
map.touchZoomRotate.enableRotation();

let carMarker=null;
let fastTaxiCurrentPosition=current;
let fastTaxiFollowEnabled=false;
let tripMarkers=[];
let tripPinsUpdateId=0;
let fastTaxiStopsTimer=null;
let currentMapType='normal';
let mapReady=false;
let pendingMapType=null;

window.invalidateFastTaxiMap=function(){
  setTimeout(()=>map.resize(),250);
};

window.rotateFastTaxiMap=function(degrees){
  if(degrees===0) map.setBearing(0);
  else map.setBearing((map.getBearing()+degrees+360)%360);
};

window.toggleMapTypeMenu=function(){
  document.getElementById('mapTypeOptions').classList.toggle('open');
};

function addRaster(id,url,attribution){
  if(!map.getSource(id)){
    map.addSource(id,{type:'raster',tiles:[url],tileSize:256,attribution:attribution});
  }
  if(!map.getLayer(id)){
    map.addLayer({id:id,type:'raster',source:id,layout:{visibility:'none'}});
  }
}

function applyMapType(type){
  currentMapType=type;
  ['satellite','transport-labels','place-labels','terrain','traffic'].forEach(id=>{
    if(map.getLayer(id)) map.setLayoutProperty(id,'visibility','none');
  });
  if(type==='satellite'||type==='hybrid'){
    map.setLayoutProperty('satellite','visibility','visible');
  }
  if(type==='hybrid'){
    map.setLayoutProperty('transport-labels','visibility','visible');
    map.setLayoutProperty('place-labels','visibility','visible');
  }
  if(type==='terrain') map.setLayoutProperty('terrain','visibility','visible');
  if(type==='traffic'){
    if(!tomtomApiKey){
      alert('TomTom API Key မတွေ့ပါ။ Build Environment ကို စစ်ဆေးပါ။');
      applyMapType('normal');
      return;
    }
    map.setLayoutProperty('traffic','visibility','visible');
  }
  document.querySelectorAll('.map-controls button').forEach(b=>b.classList.remove('active'));
  const selected=document.getElementById(type);
  if(selected) selected.classList.add('active');
  document.getElementById('mapTypeOptions').classList.remove('open');
}
window.setMapType=function(type){
  if(!mapReady){pendingMapType=type;return;}
  applyMapType(type);
};

function setGeoJSON(id,data){
  const source=map.getSource(id);
  if(source) source.setData(data);
}

window.updateFastTaxiRoute=function(lat,lng){
  const next=[Number(lat),Number(lng)];
  if(!Number.isFinite(next[0])||!Number.isFinite(next[1])) return;
  const last=routePoints.length?routePoints[routePoints.length-1]:null;
  if(!last||last[0]!==next[0]||last[1]!==next[1]) routePoints.push(next);
  if(mapReady) setGeoJSON('live-route',lineData(routePoints,'#258BFF'));
};

window.setFastTaxiFollow=function(enabled){
  fastTaxiFollowEnabled=!!enabled;
  if(fastTaxiFollowEnabled&&carMarker){
    map.easeTo({center:carMarker.getLngLat(),zoom:18,duration:400});
  }
};

function makeCarElement(){
  const el=document.createElement('div');
  el.className='car-icon';
  el.textContent='🚕';
  return el;
}
window.updateFastTaxiLocation=function(lat,lng){
  const pos=[Number(lng),Number(lat)];
  if(!Number.isFinite(pos[0])||!Number.isFinite(pos[1])) return;
  const isFirstGpsPosition=!fastTaxiCurrentPosition;
  fastTaxiCurrentPosition=[Number(lat),Number(lng)];
  if(!carMarker){
    carMarker=new maplibregl.Marker({element:makeCarElement(),anchor:'center'})
      .setLngLat(pos).setPopup(new maplibregl.Popup().setText('Fast Taxi - လက်ရှိ GPS')).addTo(map);
  }else carMarker.setLngLat(pos);
  if(fastTaxiFollowEnabled||isFirstGpsPosition) map.easeTo({center:pos,zoom:18,duration:400});
};

window.fitFastTaxiRoute=function(){
  if(routePoints.length>1){
    const bounds=new maplibregl.LngLatBounds();
    routePoints.forEach(p=>bounds.extend([p[1],p[0]]));
    map.fitBounds(bounds,{padding:35,maxZoom:16});
  }else if(routePoints.length===1){
    map.easeTo({center:[routePoints[0][1],routePoints[0][0]],zoom:16});
  }
};

async function findPlace(query){
  const placeQuery=String(query||'').trim();
  if(!placeQuery) return null;
  if(placeQuery==='Current location'||placeQuery.includes('လက်ရှိတည်နေရာ')) return fastTaxiCurrentPosition;
  const match=placeQuery.match(/^(-?\\d+(?:\\.\\d+)?),\\s*(-?\\d+(?:\\.\\d+)?)$/);
  if(match) return [Number(match[1]),Number(match[2])];
  try{
    const url='https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q='+encodeURIComponent(placeQuery);
    const response=await fetch(url);
    const results=await response.json();
    if(results.length) return [Number(results[0].lat),Number(results[0].lon)];
  }catch(error){console.log('Place search failed');}
  return null;
}

async function getFastTaxiRoadRoute(locations){
  const coordinates=locations.map(p=>String(p[1])+','+String(p[0])).join(';');
  const url='https://router.project-osrm.org/route/v1/driving/'+coordinates+'?overview=full&geometries=geojson&steps=true';
  const response=await fetch(url);
  if(!response.ok) throw new Error('Road route service unavailable');
  const data=await response.json();
  if(data.code!=='Ok'||!data.routes||!data.routes.length) throw new Error('No driving route found');
  const road=data.routes[0];
  return {
    points:road.geometry.coordinates.map(p=>[p[1],p[0]]),
    distanceKm:road.distance/1000,
    durationSeconds:road.duration,
    steps:road.legs.flatMap(leg=>leg.steps||[]),
    legDistancesKm:road.legs.map(leg=>leg.distance/1000)
  };
}

function addTripMarker(item,index,total){
  const el=document.createElement('div');
  el.className='trip-pin';
  el.textContent=index===0?'P':(index===total-1?'D':String(index));
  const marker=new maplibregl.Marker({element:el,anchor:'center'}).setLngLat([item.point[1],item.point[0]]);
  marker.setPopup(new maplibregl.Popup().setText(item.label));
  marker.addTo(map);
  tripMarkers.push(marker);
  return marker;
}

window.updateFastTaxiStops=async function(pickupValue,stopValues,destinationValue,ratePerKm,baseFareValue){
  if(!mapReady){
    await new Promise(resolve=>map.once('load',resolve));
  }
  const updateId=++tripPinsUpdateId;
  const tripPoints=[];
  const pickupPoint=await findPlace(pickupValue);
  if(pickupPoint) tripPoints.push({point:pickupPoint,label:'PICKUP / START'});
  for(let i=0;i<(stopValues||[]).length;i++){
    const point=await findPlace(stopValues[i]);
    if(point) tripPoints.push({point:point,label:'STOP '+(i+1)});
  }
  const dropPoint=await findPlace(destinationValue);
  if(dropPoint) tripPoints.push({point:dropPoint,label:'DROP-OFF / DESTINATION'});
  if(updateId!==tripPinsUpdateId) return;

  tripMarkers.forEach(m=>m.remove());
  tripMarkers=[];
  setGeoJSON('trip-route',emptyData());

  tripPoints.forEach((item,index)=>addTripMarker(item,index,tripPoints.length));
  const locations=tripPoints.map(item=>item.point);

  if(locations.length>=2){
    try{
      const road=await getFastTaxiRoadRoute(locations);
      if(updateId!==tripPinsUpdateId) return;
      setGeoJSON('trip-route',lineData(road.points,'#FFB547'));
      window.fastTaxiPlannedDistanceKm=road.distanceKm;
      window.fastTaxiPlannedDurationSeconds=road.durationSeconds;
      window.fastTaxiRoadSteps=road.steps;

      const rate=Number.isFinite(Number(ratePerKm))?Number(ratePerKm):1000;
      const base=Number.isFinite(Number(baseFareValue))?Number(baseFareValue):5000;
      let cumulative=0;
      tripMarkers.forEach((marker,index)=>{
        if(index===0){
          marker.setPopup(new maplibregl.Popup().setHTML('PICKUP / START<br>အခြေခံခ: '+base.toLocaleString()+' ကျပ်'));
          return;
        }
        const leg=road.legDistancesKm[index-1]||0;
        cumulative+=leg;
        const legFare=Math.round(leg*rate);
        const total=Math.round(base+cumulative*rate);
        marker.setPopup(new maplibregl.Popup().setHTML(
          tripPoints[index].label+
          '<br>ယခင်မှတ်တိုင်မှ: '+leg.toFixed(2)+' KM'+
          '<br>ဒီအပိုင်းခ: '+legFare.toLocaleString()+' ကျပ်'+
          '<br>စုစုပေါင်းခ: '+total.toLocaleString()+' ကျပ်'
        ));
      });
      if(!fastTaxiCurrentPosition){
        const bounds=new maplibregl.LngLatBounds();
        road.points.forEach(p=>bounds.extend([p[1],p[0]]));
        map.fitBounds(bounds,{padding:35});
      }
    }catch(error){
      if(updateId!==tripPinsUpdateId) return;
      console.log('Road route failed; showing straight route');
      window.fastTaxiPlannedDistanceKm=0;
      window.fastTaxiPlannedDurationSeconds=0;
      window.fastTaxiRoadSteps=[];
      setGeoJSON('trip-route',lineData(locations,'#FFB547'));
      if(!fastTaxiCurrentPosition){
        const bounds=new maplibregl.LngLatBounds();
        locations.forEach(p=>bounds.extend([p[1],p[0]]));
        map.fitBounds(bounds,{padding:35});
      }
    }
  }else if(locations.length===1&&!current){
    map.easeTo({center:[locations[0][1],locations[0][0]],zoom:18});
  }
};

window.prepareFastTaxiReceipt=async function(pickupValue,stopValues,destinationValue,ratePerKm,baseFareValue){
  try{
    await window.updateFastTaxiStops(pickupValue,stopValues,destinationValue,ratePerKm,baseFareValue);
    map.resize();

    const bounds=new maplibregl.LngLatBounds();
    let hasBounds=false;
    tripMarkers.forEach(marker=>{
      bounds.extend(marker.getLngLat());
      hasBounds=true;
    });
    if(hasBounds) map.fitBounds(bounds,{padding:45,maxZoom:16,duration:0});

    await new Promise(resolve=>{
      let finished=false;
      const finish=()=>{
        if(finished) return;
        finished=true;
        clearTimeout(timer);
        resolve();
      };
      const timer=setTimeout(finish,12000);
      map.once('idle',finish);
      map.triggerRepaint();
    });

    await new Promise(resolve=>setTimeout(resolve,400));
    map.resize();
    window.ReactNativeWebView?.postMessage(JSON.stringify({type:'RECEIPT_MAP_READY'}));
  }catch(error){
    window.ReactNativeWebView?.postMessage(JSON.stringify({type:'RECEIPT_MAP_ERROR',message:String(error)}));
  }
};

window.scheduleFastTaxiStops=function(pickupValue,stopValues,destinationValue,ratePerKm,baseFareValue){
  if(fastTaxiStopsTimer) clearTimeout(fastTaxiStopsTimer);
  fastTaxiStopsTimer=setTimeout(()=>{
    window.updateFastTaxiStops(pickupValue,stopValues,destinationValue,ratePerKm,baseFareValue);
  },1000);
};

map.on('load',function(){
  mapReady=true;
  map.addSource('live-route',{type:'geojson',data:lineData(routePoints,'#258BFF')});
  map.addLayer({id:'live-route-line',type:'line',source:'live-route',paint:{'line-color':'#258BFF','line-width':5,'line-opacity':0.95}});
  map.addSource('trip-route',{type:'geojson',data:emptyData()});
  map.addLayer({id:'trip-route-line',type:'line',source:'trip-route',paint:{'line-color':'#FFB547','line-width':5,'line-opacity':0.95,'line-dasharray':[1,0]}});
  addRaster('satellite','https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}','Tiles © Esri');
  addRaster('transport-labels','https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}','Labels © Esri');
  addRaster('place-labels','https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}','Places © Esri');
  addRaster('terrain','https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}','Terrain © Esri');
  if(tomtomApiKey){
    addRaster('traffic','https://api.tomtom.com/maps/orbis/traffic/flow/raster/tile/{z}/{x}/{y}?apiVersion=2&style=light&key='+encodeURIComponent(tomtomApiKey),'Traffic © TomTom');
  }
  if(pendingMapType){
    const requestedType=pendingMapType;
    pendingMapType=null;
    applyMapType(requestedType);
  }
  if(current) window.updateFastTaxiLocation(current[0],current[1]);
  if(routePoints.length>1) setGeoJSON('live-route',lineData(routePoints,'#258BFF'));
  window.updateFastTaxiStops(pickupText,stopsText,destinationText);
  window.ReactNativeWebView?.postMessage(JSON.stringify({type:'MAP_READY',rotation:true}));
});

map.on('error',function(event){
  console.log('MapLibre error',event.error||event);
});
map.on('webglcontextlost',function(){
  window.ReactNativeWebView?.postMessage(JSON.stringify({type:'MAP_ERROR',message:'Map WebGL context lost'}));
});
}

function loadFastTaxiScript(urls,callback,index=0){
  if(index>=urls.length){callback(false);return;}
  const script=document.createElement('script');
  script.src=urls[index];
  script.onload=()=>callback(true);
  script.onerror=()=>{script.remove();loadFastTaxiScript(urls,callback,index+1);};
  document.head.appendChild(script);
}
loadFastTaxiScript([
  'https://cdn.jsdelivr.net/npm/maplibre-gl@5.6.2/dist/maplibre-gl.js',
  'https://unpkg.com/maplibre-gl@5.6.2/dist/maplibre-gl.js'
],function(loaded){
  if(!loaded){
    window.ReactNativeWebView?.postMessage(JSON.stringify({type:'MAP_ERROR',message:'MapLibre CDN ချိတ်ဆက်မရပါ'}));
    return;
  }
  initializeFastTaxiMap();
});
</script>
</body>
</html>`, []);

  async function startGPS() {
    try {
      setGpsStatus("Checking GPS...");
      const enabled = await Location.hasServicesEnabledAsync();

      if (!enabled) {
        setGpsStatus("GPS ပိတ်ထားသည်");
        Alert.alert("GPS ပိတ်ထားသည်", "ဖုန်း Settings မှ Location ကို ဖွင့်ပေးပါ။");
        return;
      }

      const permission = await Location.requestForegroundPermissionsAsync();

      if (permission.status !== "granted") {
        setGpsStatus("Location permission denied");
        Alert.alert("ခွင့်ပြုချက်လိုအပ်သည်", "App Settings မှ Location permission ကို Allow လုပ်ပေးပါ။");
        return;
      }

      setGpsStatus("Getting location...");
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Low
      });

      const point = {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude
      };

      setCoords(point);
      setRoute(old => [...old, point]);
      setGpsStatus("GPS ချိတ်ဆက်ပြီးပါပြီ");
      await updatePickupName(point, setPickup);
    } catch (error) {
      setGpsStatus("GPS အမှား");
      Alert.alert("GPS အမှား", String(error?.message || error));
    }
  }

  async function addGPSPoint() {
    try {
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const point = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      setCoords(point);
      setRoute(old => [...old, point]);
      setGpsStatus("GPS အသစ်ပြင်ဆင်ပြီးပါပြီ");
    } catch {
      Alert.alert("GPS အမှား", "GPS တည်နေရာကို update မလုပ်နိုင်ပါ။");
    }
  }

  function beginTrip() {
    fastTaxiVibrate("success");
    setRoute([]);
    setDistance("0");
    lastGpsPoint.current = null;
    lastGpsTimestamp.current = null;
    pendingDistanceKm.current = 0;
    movingReadings.current = 0;
    gpsPoorReadings.current = 0;
    gpsGoodReadings.current = 0;
    setCurrentSpeed(0);
    setActiveTrip(true);
    mapWebViewRef.current?.injectJavaScript(
      "if (window.setFastTaxiFollow) { window.setFastTaxiFollow(true); } true;"
    );
    setTripStarted(new Date().toISOString());
    setGpsStatus("ခရီးစတင်ပြီး · GPS စောင့်နေသည်");
  }

  async function captureReceiptMap(recordId) {
    if (!mapCaptureRef.current || !mapReady) {
      throw new Error("မြေပုံကို အရင်ဖွင့်ပြီး ပြသထားပါ။");
    }

    if (!showNativeMapTest) {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          if (receiptMapReadyRef.current) {
            receiptMapReadyRef.current = null;
            reject(new Error("Map pin ပြင်ဆင်မှု အချိန်ကျော်သွားပါသည်။"));
          }
        }, 30000);

        receiptMapReadyRef.current = {
          resolve: () => { clearTimeout(timer); resolve(); },
          reject: error => { clearTimeout(timer); reject(error); }
        };

        mapWebViewRef.current?.injectJavaScript(
          `if (window.setFastTaxiFollow) window.setFastTaxiFollow(false);
           if (window.prepareFastTaxiReceipt) {
             window.prepareFastTaxiReceipt(
               ${JSON.stringify(pickup)},
               ${JSON.stringify(stops)},
               ${JSON.stringify(destination)},
               ${JSON.stringify(Number(rate) || 1000)},
               ${JSON.stringify(Number(baseFare) || 5000)}
             );
           } else {
             window.ReactNativeWebView.postMessage(JSON.stringify({
               type: 'RECEIPT_MAP_ERROR', message: 'Map preparation function မတွေ့ပါ'
             }));
           }
           true;`
        );
      });
    }

    await new Promise(resolve => setTimeout(resolve, 500));

    const tempUri = await captureRef(mapCaptureRef, {
      format: "jpg",
      quality: 0.9,
      result: "tmpfile",
      handleGLSurfaceViewOnAndroid: true
    });

    const folder = new Directory(Paths.document, "FastTaxiReceipts");
    folder.create({ idempotent: true, intermediates: true });

    const savedFile = new File(folder, `receipt-map-${recordId}.jpg`);
    if (savedFile.exists) savedFile.delete();

    new File(tempUri).copy(savedFile);
    return savedFile.uri;
  }

  async function createReceiptHtml(trip) {
    const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[ch]);

    let mapHtmlImage = '<p>မြေပုံပုံ မရရှိပါ</p>';
    if (trip.mapImageUri) {
      const mapFile = new File(trip.mapImageUri);
      if (mapFile.exists) {
        const imageBase64 = await mapFile.base64();
        mapHtmlImage = `<img src="data:image/jpeg;base64,${imageBase64}" style="width:100%;height:auto;border-radius:8px;" />`;
      }
    }

    const stopsHtml = (trip.stops || []).map((stop, index) => {
      const stopName = typeof stop === "string"
        ? stop
        : (stop?.address || stop?.name || stop?.title || "မသိရှိပါ");
      return `<p>မှတ်တိုင် ${index + 1} - ${escapeHtml(stopName)}</p>`;
    }).join("");

    return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
      body{font-family:Arial,sans-serif;padding:24px;color:#172033}
      h1{color:#087bda;font-size:23px}h2{font-size:17px;margin-top:24px}
      .row{display:flex;justify-content:space-between;border-bottom:1px solid #ddd;padding:9px 0;gap:15px}
      .label{color:#555}.value{text-align:right;font-weight:bold}
      .total{font-size:21px;color:#087bda;font-weight:bold;margin-top:18px}
      img{max-width:100%}p{line-height:1.5}
    </style></head><body>
      <h1>FAST TAXI · ခရီးစဉ်ပြေစာ</h1>
      <div class="row"><span class="label">ယာဉ်မောင်း</span><span class="value">${escapeHtml(trip.driver)}</span></div>
      <div class="row"><span class="label">ယာဉ်နံပါတ်</span><span class="value">${escapeHtml(trip.carNumber)}</span></div>
      <div class="row"><span class="label">စတင်ချိန်</span><span class="value">${escapeHtml(trip.startTime)}</span></div>
      <div class="row"><span class="label">ပြီးဆုံးချိန်</span><span class="value">${escapeHtml(trip.endTime)}</span></div>
      <h2>ခရီးစဉ်လမ်းကြောင်း</h2>
      <p>စတင်နေရာ - ${escapeHtml(trip.pickup)}</p>
      ${stopsHtml}
      <p>ခရီးဆုံးနေရာ - ${escapeHtml(trip.destination)}</p>
      <div class="row"><span class="label">အကွာအဝေး</span><span class="value">${Number(trip.distanceKm || 0).toFixed(3)} KM</span></div>
      <div class="row"><span class="label">အခြေခံခ</span><span class="value">${money(trip.baseFare || 0)} ကျပ်</span></div>
      <div class="row"><span class="label">အချိန်ပိုကြေး</span><span class="value">${money(trip.timeSurcharge || 0)} ကျပ်</span></div>
      <div class="row"><span class="label">တစ်ကီလိုမီတာနှုန်း</span><span class="value">${money(trip.ratePerKm || 0)} ကျပ်</span></div>
      <p class="total">စုစုပေါင်း - ${money(trip.total || 0)} ကျပ်</p>
      <h2>GPS ခရီးစဉ်မြေပုံ</h2>${mapHtmlImage}
    </body></html>`;
  }

  async function handleReceiptAction(trip, action) {
    try {
      const html = await createReceiptHtml(trip);
      if (action === "print") {
        await Print.printAsync({ html });
        return;
      }

      const pdf = await Print.printToFileAsync({ html, base64: false });
      const folder = new Directory(Paths.document, "FastTaxiReceipts");
      folder.create({ idempotent: true, intermediates: true });
      const savedPdf = new File(folder, `receipt-${trip.id}.pdf`);
      if (savedPdf.exists) savedPdf.delete();
      new File(pdf.uri).copy(savedPdf);

      if (action === "share") {
        await Sharing.shareAsync(savedPdf.uri, {
          mimeType: "application/pdf",
          dialogTitle: "Fast Taxi ခရီးစဉ်ပြေစာ"
        });
      } else {
        Alert.alert("သိမ်းပြီးပါပြီ", `PDF Receipt ကို FastTaxiReceipts Folder ထဲ သိမ်းပြီးပါပြီ။`);
      }
    } catch (error) {
      Alert.alert("Receipt မအောင်မြင်ပါ", error?.message || "PDF ပြုလုပ်ရာတွင် အမှားရှိနေပါသည်။");
    }
  }

  async function finishTrip() {
    if (!mapCaptureRef.current || !mapReady) {
      Alert.alert(
        "မြေပုံကို အရင်ဖွင့်ပါ",
        "Receipt ထဲမှာ မြေပုံပုံပါဝင်ဖို့ မြေပုံစာမျက်နှာကို အရင်ဖွင့်ပါ။",
        [{ text: "မြေပုံဖွင့်ရန်", onPress: () => setScreen("home") }, { text: "မလုပ်တော့ပါ", style: "cancel" }]
      );
      return;
    }

    fastTaxiVibrate("success");
    const tripId = String(Date.now());
    let receiptMapUri;

    try {
      receiptMapUri = await captureReceiptMap(tripId);
    } catch (error) {
      fastTaxiVibrate("error");
      Alert.alert("မြေပုံပုံ သိမ်းမရပါ", `${error?.message || "မြေပုံပုံ ဖမ်းယူမှု မအောင်မြင်ပါ"}\nခရီးစဉ် မပိတ်သေးပါ။`);
      return;
    }

    const tripEndDate = new Date();
    const tripStartDate = tripStarted ? new Date(tripStarted) : tripEndDate;
    const record = {
      id: tripId, driver: driverName, carNumber,
      pickup, stops: [...stops], destination: destination || "ခရီးဆုံးနေရာ မသတ်မှတ်ရသေးပါ",
      startTime: tripStartDate.toLocaleString(),
      endTime: tripEndDate.toLocaleString(),
      startTimeISO: tripStartDate.toISOString(),
      endTimeISO: tripEndDate.toISOString(),
      distanceKm: Number(distance) || 0, baseFare: Number(baseFare) || 0, timeSurcharge,
      ratePerKm: Number(rate) || 0, total, route, mapImageUri: receiptMapUri, status: "Completed", syncStatus: "pending"
    };

    // Save locally first so trip history is not lost
    setHistory(old => [record, ...old]);
    setActiveTrip(false);
    mapWebViewRef.current?.injectJavaScript(
      "if (window.setFastTaxiFollow) { window.setFastTaxiFollow(false); } if (window.fitFastTaxiRoute) { window.fitFastTaxiRoute(); } true;"
    );
    setGpsStatus("ခရီးစဉ် သိမ်းပြီးပါပြီ");

    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      const user = userData?.user;
      if (!user) throw new Error("အကောင့်ဝင်ထားမှု မတွေ့ပါ");

      const { error } = await supabase.from("driver_trips").insert({
        user_id: user.id,
        client_trip_id: record.id,
        driver_name: driverName,
        car_number: carNumber,
        start_time: record.startTimeISO,
        end_time: record.endTimeISO,
        pickup: pickup,
        destination: record.destination,
        distance_km: record.distanceKm,
        fare_kyat: total,
        route: route
      });
      if (error) throw error;
      setHistory(old => old.map(t => t.id === record.id ? { ...t, syncStatus: "synced" } : t));

      Alert.alert("ခရီးစဉ် သိမ်းပြီးပါပြီ", `စုစုပေါင်း ${money(total)} ကျပ်\nအွန်လိုင်းမှာပါ သိမ်းပြီးပါပြီ။`);
    } catch (error) {
      fastTaxiVibrate("error");
      Alert.alert(
        "ဖုန်းထဲတွင် ခရီးစဉ် သိမ်းပြီးပါပြီ",
        `စုစုပေါင်း ${money(total)} ကျပ်\nအွန်လိုင်းမှာ မသိမ်းနိုင်ပါ။ ဖုန်းထဲမှာတော့ သိမ်းထားပါတယ်။\n${error?.message || ""}`
      );
    }
  }


  async function syncPendingTrips() {
    const pending = history.filter(t => t.syncStatus === "pending");
    if (pending.length === 0) {
      Alert.alert("အသစ်တင်ရန် မရှိပါ", "Online မတင်ရသေးသော ခရီးစဉ် မရှိပါ။");
      return;
    }

    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      const user = userData?.user;
      if (!user) throw new Error("အကောင့်ဝင်ထားမှု မတွေ့ပါ");

      const syncedIds = [];
      const failedIds = [];

      for (const t of pending) {
        try {
          const { data: existing, error: checkError } = await supabase
            .from("driver_trips")
            .select("id")
            .eq("client_trip_id", String(t.id))
            .eq("user_id", user.id)
            .maybeSingle();

          if (checkError) throw checkError;

          if (!existing) {
            const { error } = await supabase.from("driver_trips").insert({
              user_id: user.id,
              client_trip_id: String(t.id),
              driver_name: t.driver || driverName,
              car_number: t.carNumber || carNumber,
              start_time: t.startTimeISO || new Date(t.startTime).toISOString(),
              end_time: t.endTimeISO || new Date(t.endTime).toISOString(),
              pickup: t.pickup || "",
              destination: t.destination || "",
              distance_km: Number(t.distanceKm) || 0,
              fare_kyat: Number(t.total) || 0,
              route: Array.isArray(t.route) ? t.route : []
            });
            if (error) throw error;
          }

          syncedIds.push(String(t.id));
        } catch (e) {
          failedIds.push(String(t.id));
        }
      }

      setHistory(old => old.map(t =>
        syncedIds.includes(String(t.id)) ? { ...t, syncStatus: "synced" } : t
      ));

      Alert.alert(
        "Online Sync ပြီးပါပြီ",
        `အောင်မြင်: ${syncedIds.length} ခု\nမအောင်မြင်: ${failedIds.length} ခု`
      );
    } catch (error) {
      Alert.alert("Sync မအောင်မြင်ပါ", error?.message || "အမှားတစ်ခု ဖြစ်နေပါသည်။");
    }
  }

  async function savePricing() {
    const values = {
      base_fare: Number(baseFare),
      rate_per_km: Number(rate),
      min_base_fare: Number(minBaseFare),
      max_base_fare: Number(maxBaseFare),
      min_rate_per_km: Number(minRate),
      max_rate_per_km: Number(maxRate)
    };

    if (Object.values(values).some(v => !Number.isFinite(v) || v < 0)) {
      Alert.alert("အချက်အလက်မှားနေပါသည်", "နှုန်းထားအားလုံးကို မှန်ကန်သော ဂဏန်းများ ဖြည့်ပါ။");
      return;
    }
    if (values.min_base_fare > values.base_fare || values.base_fare > values.max_base_fare ||
        values.min_rate_per_km > values.rate_per_km || values.rate_per_km > values.max_rate_per_km) {
      Alert.alert("နှုန်းထားစစ်ဆေးပါ", "မူလနှုန်းထားသည် အနည်းဆုံးနှင့် အများဆုံး ကန့်သတ်ချက်အတွင်း ရှိရပါမည်။");
      return;
    }

    try {
      const { data: row, error: readError } = await supabase
        .from("taxi_pricing")
        .select("id")
        .order("id", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (readError) throw readError;
      if (!row) throw new Error("Pricing အချက်အလက် မတွေ့ပါ။");

      const { error } = await supabase
        .from("taxi_pricing")
        .update({ ...values, updated_at: new Date().toISOString() })
        .eq("id", row.id);
      if (error) throw error;

      Alert.alert("သိမ်းပြီးပါပြီ", "ယာဉ်မောင်းခနှုန်းထားများ ပြင်ဆင်ပြီးပါပြီ။");
    } catch (error) {
      Alert.alert("သိမ်းမရပါ", error.message || "အမှားတစ်ခု ဖြစ်ပွားပါသည်။");
    }
  }

  async function saveDriverPricing() {
    const values = {
      custom_base_fare: Number(baseFare),
      custom_rate_per_km: Number(rate)
    };

    if (Object.values(values).some(v => !Number.isFinite(v) || v < 0)) {
      Alert.alert("အချက်အလက်မှားနေပါသည်", "နှုန်းထားကို မှန်ကန်သော ဂဏန်းဖြည့်ပါ။");
      return;
    }

    if (
      values.custom_base_fare < Number(minBaseFare) ||
      values.custom_base_fare > Number(maxBaseFare) ||
      values.custom_rate_per_km < Number(minRate) ||
      values.custom_rate_per_km > Number(maxRate)
    ) {
      Alert.alert("နှုန်းထားကန့်သတ်ချက်", "Admin သတ်မှတ်ထားသော အနည်းဆုံးနှင့် အများဆုံးနှုန်းအတွင်း ဖြည့်ပါ။");
      return;
    }

    try {
      const { data, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      const user = data?.user;
      if (!user) throw new Error("အကောင့်ဝင်ထားမှု မတွေ့ပါ။");

      const { data: profile, error: readError } = await supabase
        .from("driver_profiles")
        .select("user_id")
        .eq("user_id", user.id)
        .maybeSingle();
      if (readError) throw readError;

      let result;
      if (profile) {
        result = await supabase
          .from("driver_profiles")
          .update(values)
          .eq("user_id", user.id);
      } else {
        result = await supabase
          .from("driver_profiles")
          .insert({ user_id: user.id, ...values });
      }

      if (result.error) throw result.error;
      Alert.alert("သိမ်းပြီးပါပြီ", "သင့်ကိုယ်ပိုင် ယာဉ်မောင်းခနှုန်းထားများ သိမ်းပြီးပါပြီ။");
    } catch (error) {
      Alert.alert("သိမ်းမရပါ", error.message || "အမှားတစ်ခု ဖြစ်ပွားပါသည်။");
    }
  }

  async function changePassword() {
    if (!newPassword.trim() || !confirmNewPassword.trim()) {
      Alert.alert("Password", "Password အသစ်နှစ်နေရာလုံး ဖြည့်ပါ။");
      return;
    }
    if (newPassword.length < 6) {
      Alert.alert("Password", "Password အနည်းဆုံး ၆ လုံး ရှိရပါမယ်။");
      return;
    }
    if (newPassword !== confirmNewPassword) {
      Alert.alert("Password မတူပါ", "Password အသစ်နှစ်ခု တူညီအောင် ဖြည့်ပါ။");
      return;
    }
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword("");
      setConfirmNewPassword("");
      Alert.alert("အောင်မြင်ပါပြီ", "Password အသစ် ပြောင်းပြီးပါပြီ။");
    } catch (error) {
      Alert.alert("Password ပြောင်းမရပါ", error.message || "အမှားတစ်ခု ဖြစ်ပွားပါသည်။");
    }
  }


  async function submitSupportRequest() {
    if (!supportMessage.trim()) {
      Alert.alert("အကြောင်းအရာ လိုအပ်ပါသည်", "တိုင်ကြားချက် သို့မဟုတ် မေးမြန်းလိုသည့်အကြောင်းအရာကို ဖြည့်ပါ။");
      return;
    }
    setSupportSending(true);
    try {
      const { data, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      const user = data?.user;
      if (!user) throw new Error("အကောင့်ဝင်ထားမှု မတွေ့ပါ။");

      const { error } = await supabase.from("support_requests").insert({
        driver_id: user.id,
        driver_email: user.email || driver,
        category: supportCategory,
        message: supportMessage.trim()
      });
      if (error) throw error;

      setSupportMessage("");
      Alert.alert("ပေးပို့ပြီးပါပြီ", "သင့်တောင်းဆိုချက်ကို Admin ထံ ပေးပို့ပြီးပါပြီ။");
    } catch (error) {
      Alert.alert("ပေးပို့မရပါ", error.message || "အမှားတစ်ခု ဖြစ်ပွားပါသည်။");
    } finally {
      setSupportSending(false);
    }
  }

  async function loadAdminSupportRequests() {
  setAdminSupportLoading(true);
  try {
    const { data, error } = await supabase
      .from("support_requests")
      .select("id, driver_email, category, message, status, admin_reply, created_at")
      .order("created_at", { ascending: false });

    if (error) throw error;
    setAdminSupportRequests(data || []);
  } catch (error) {
    Alert.alert("Support စာရင်း ဖတ်မရပါ", error.message);
  } finally {
    setAdminSupportLoading(false);
  }
}

async function updateAdminSupportStatus(requestId, newStatus) {
  try {
    const { error } = await supabase
      .from("support_requests")
      .update({ status: newStatus })
      .eq("id", requestId);

    if (error) throw error;

    await loadAdminSupportRequests();
    Alert.alert("အောင်မြင်ပါပြီ", "Support အခြေအနေ ပြောင်းပြီးပါပြီ။");
  } catch (error) {
    Alert.alert("Status ပြောင်းမရပါ", error.message);
  }
}

async function sendAdminReply(requestId) {
  const reply = (adminReplyDrafts[requestId] || "").trim();

  if (!reply) {
    Alert.alert("စာပြန်ရန်", "ပြန်စာအကြောင်းအရာ ဖြည့်ပါ။");
    return;
  }

  try {
    const { error } = await supabase
      .from("support_requests")
      .update({ admin_reply: reply })
      .eq("id", requestId);

    if (error) throw error;

    setAdminReplyDrafts(prev => ({ ...prev, [requestId]: "" }));
    await loadAdminSupportRequests();
    Alert.alert("အောင်မြင်ပါပြီ", "ယာဉ်မောင်းထံ ပြန်စာပို့ပြီးပါပြီ။");
  } catch (error) {
    Alert.alert("စာပြန်မပို့နိုင်ပါ", error.message);
  }
}

async function loadMySupportRequests() {
  setMySupportLoading(true);
  try {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError) throw authError;
    if (!authData?.user) throw new Error("အကောင့်ဝင်ထားမှု မတွေ့ပါ။");

    const { data, error } = await supabase
      .from("support_requests")
      .select("id, category, message, status, admin_reply, created_at")
      .eq("driver_id", authData.user.id)
      .order("created_at", { ascending: false });

    if (error) throw error;
    setMySupportRequests(data || []);
  } catch (error) {
    Alert.alert("တောင်းဆိုချက် ဖတ်မရပါ", error.message);
  } finally {
    setMySupportLoading(false);
  }
}


async function loadDriverGroups() {
  setDriverGroupsLoading(true);
  try {
    const { data, error } = await supabase
      .from("driver_groups")
      .select("id, name, description, created_at")
      .order("created_at", { ascending: false });

    if (error) throw error;
    setDriverGroups(data || []);
  } catch (error) {
    Alert.alert("Group စာရင်း ဖတ်မရပါ", error.message);
  } finally {
    setDriverGroupsLoading(false);
  }
}

async function loadGroupDrivers() {
  try {
    const { data, error } = await supabase
      .from("driver_profiles")
      .select("user_id, driver_name, car_number, email, phone, status, nrc_number, address, car_type, car_model, car_color, license_number, profile_photo_url")
      .order("driver_name", { ascending: true });

    if (error) throw error;
    setGroupDrivers(data || []);
  } catch (error) {
    Alert.alert("ယာဉ်မောင်းစာရင်း ဖတ်မရပါ", error.message);
  }
}

async function loadGroupMembers(groupId) {
  if (!groupId) return;
  setSelectedGroupId(groupId);
  try {
    const { data, error } = await supabase
      .from("driver_group_members")
      .select("user_id")
      .eq("group_id", groupId);

    if (error) throw error;
    setGroupMembers(data || []);
  } catch (error) {
    Alert.alert("အဖွဲ့ဝင်စာရင်း ဖတ်မရပါ", error.message);
  }
}

async function createDriverGroup() {
  const name = driverGroupName.trim();
  if (!name) {
    Alert.alert("Group အမည်လိုအပ်ပါသည်", "Group အမည် ဖြည့်ပါ။");
    return;
  }

  try {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError) throw authError;
    if (!authData?.user) throw new Error("အကောင့်ဝင်ထားမှု မတွေ့ပါ။");

    const { data, error } = await supabase
      .from("driver_groups")
      .insert({
        name,
        description: driverGroupDescription.trim(),
        created_by: authData.user.id
      })
      .select("id")
      .single();

    if (error) throw error;

    setDriverGroupName("");
    setDriverGroupDescription("");
    await loadDriverGroups();
    await loadGroupMembers(data.id);
    Alert.alert("အောင်မြင်ပါပြီ", "Driver Group အသစ် ဖန်တီးပြီးပါပြီ။");
  } catch (error) {
    Alert.alert("Group ဖန်တီးမရပါ", error.message);
  }
}

async function toggleDriverGroupMember(userId) {
  if (!selectedGroupId || !userId) {
    Alert.alert("Group ရွေးပါ", "အရင်ဆုံး Group တစ်ခုကို ရွေးပါ။");
    return;
  }

  const isMember = groupMembers.some((item) => item.user_id === userId);

  try {
    if (isMember) {
      const { error } = await supabase
        .from("driver_group_members")
        .delete()
        .eq("group_id", selectedGroupId)
        .eq("user_id", userId);
      if (error) throw error;
    } else {
      const { error } = await supabase
        .from("driver_group_members")
        .insert({ group_id: selectedGroupId, user_id: userId });
      if (error) throw error;
    }

    await loadGroupMembers(selectedGroupId);
  } catch (error) {
    Alert.alert("အဖွဲ့ဝင်စာရင်း ပြင်မရပါ", error.message);
  }
}

async function saveDriverGroup() {
  if (!selectedGroupId) return;
  const name = editGroupName.trim();

  if (!name) {
    Alert.alert("Group အမည်လိုအပ်ပါသည်", "Group အမည် ဖြည့်ပါ။");
    return;
  }

  try {
    const { error } = await supabase
      .from("driver_groups")
      .update({ name, description: editGroupDescription.trim() })
      .eq("id", selectedGroupId);

    if (error) throw error;
    await loadDriverGroups();
    Alert.alert("အောင်မြင်ပါပြီ", "Group အချက်အလက် ပြင်ဆင်ပြီးပါပြီ။");
  } catch (error) {
    Alert.alert("Group ပြင်မရပါ", error.message);
  }
}

function confirmDeleteDriverGroup(groupId, groupName) {
  Alert.alert(
    "Group ဖျက်ရန် အတည်ပြုပါ",
    `"${groupName}" ကို ဖျက်မှာ သေချာပါသလား။ အဖွဲ့ဝင်စာရင်းလည်း ဖျက်သွားပါမည်။`,
    [
      { text: "မဖျက်တော့ပါ", style: "cancel" },
      {
        text: "ဖျက်မည်",
        style: "destructive",
        onPress: async () => {
          try {
            const { error } = await supabase
              .from("driver_groups")
              .delete()
              .eq("id", groupId);

            if (error) throw error;

            if (selectedGroupId === groupId) {
              setSelectedGroupId("");
              setGroupMembers([]);
              setEditGroupName("");
              setEditGroupDescription("");
            }

            await loadDriverGroups();
            Alert.alert("အောင်မြင်ပါပြီ", "Group ကို ဖျက်ပြီးပါပြီ။");
          } catch (error) {
            Alert.alert("Group ဖျက်မရပါ", error.message);
          }
        }
      }
    ]
  );
}

async function updateDriverStatus(userId, status) {
  try {
    const { error } = await supabase
      .from("driver_profiles")
      .update({ status })
      .eq("user_id", userId);

    if (error) throw error;

    await loadGroupDrivers();
    Alert.alert(
      "အောင်မြင်ပါပြီ",
      status === "active"
        ? "ယာဉ်မောင်းအကောင့်ကို Active ပြောင်းပြီးပါပြီ။"
        : "ယာဉ်မောင်းအကောင့်ကို Suspended ပြောင်းပြီးပါပြီ။"
    );
  } catch (error) {
    Alert.alert("အခြေအနေ ပြောင်းမရပါ", error.message);
  }
}

async function saveDriverProfile() {
    try {
      const { data, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      const user = data?.user;
      if (!user) throw new Error("အကောင့်ဝင်ထားမှု မတွေ့ပါ။");

      const values = {
        driver_name: driverName.trim(),
        car_number: carNumber.trim(),
        phone: profilePhone.trim(),
        nrc_number: profileNrc.trim(),
        address: profileAddress.trim(),
        car_type: carType.trim(),
        car_model: carModel.trim(),
        car_color: carColor.trim(),
        license_number: licenseNumber.trim(),
        profile_photo_url: profilePhotoUrl.trim(),
        email: user.email,
        updated_at: new Date().toISOString()
      };

      if (!values.driver_name || !values.car_number) {
        Alert.alert("အချက်အလက်လိုအပ်ပါသည်", "ယာဉ်မောင်းအမည်နှင့် ယာဉ်နံပါတ် ဖြည့်ပါ။");
        return;
      }

      const { error } = await supabase
        .from("driver_profiles")
        .upsert({ user_id: user.id, ...values }, { onConflict: "user_id" });

      if (error) throw error;

      await AsyncStorage.setItem(STORE_KEY, JSON.stringify({ history, driverName, carNumber }));
      Alert.alert("သိမ်းပြီးပါပြီ", "ကိုယ်ရေးအချက်အလက်များ Database ထဲ သိမ်းပြီးပါပြီ။");
    } catch (error) {
      Alert.alert("သိမ်းမရပါ", error.message || "အမှားတစ်ခု ဖြစ်ပွားပါသည်။");
    }
  }

  async function login() {
    if (!driver.trim() || !password.trim()) {
      Alert.alert("အကောင့်ဝင်ရန်", "Email နှင့် Password ဖြည့်ပါ။");
      return;
    }

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: driver.trim(),
        password: password
      });

      if (error) throw error;

      const user = data.user;
      const { data: profile } = await supabase
        .from("driver_profiles")
        .select("car_number, role, custom_base_fare, custom_rate_per_km, driver_name, phone, nrc_number, address, car_type, car_model, car_color, license_number, profile_photo_url")
        .eq("user_id", user.id)
        .maybeSingle();

      const savedCar = profile?.car_number || user.user_metadata?.car_number || "";
      const savedRole = profile?.role || "driver";
      setUserRole(savedRole);

      const { data: pricing, error: pricingError } = await supabase
        .from("taxi_pricing")
        .select("base_fare, rate_per_km, min_base_fare, max_base_fare, min_rate_per_km, max_rate_per_km")
        .order("id", { ascending: true })
        .limit(1)
        .maybeSingle();

      if (pricingError) throw pricingError;
      if (pricing) {
        setBaseFare(String(pricing.base_fare));
        setRate(String(pricing.rate_per_km));
        setMinBaseFare(String(pricing.min_base_fare));
        setMaxBaseFare(String(pricing.max_base_fare));
        setMinRate(String(pricing.min_rate_per_km));
        setMaxRate(String(pricing.max_rate_per_km));
      }
      if (savedRole === "driver" && profile) {
        if (profile.custom_base_fare !== null && profile.custom_base_fare !== undefined) {
          setBaseFare(String(profile.custom_base_fare));
        }
        if (profile.custom_rate_per_km !== null && profile.custom_rate_per_km !== undefined) {
          setRate(String(profile.custom_rate_per_km));
        }
      }

      if (!profile && savedCar) {
        await supabase.from("driver_profiles").upsert({
          user_id: user.id,
          car_number: savedCar
        }, { onConflict: "user_id" });
      }

      setDriverName(profile?.driver_name || user.user_metadata?.driver_name || "ယာဉ်မောင်း");
      setCarNumber(savedCar);
      setProfilePhone(profile?.phone || "");
      setProfileNrc(profile?.nrc_number || "");
      setProfileAddress(profile?.address || "");
      setCarType(profile?.car_type || "");
      setCarModel(profile?.car_model || "");
      setCarColor(profile?.car_color || "");
      setLicenseNumber(profile?.license_number || "");
      setProfilePhotoUrl(profile?.profile_photo_url || "");

      await AsyncStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify({
        userId: user.id,
            email: user.email || "",
        profile: {
          car_number: profile?.car_number || savedCar,
          role: profile?.role || savedRole,
          custom_base_fare: profile?.custom_base_fare ?? null,
          custom_rate_per_km: profile?.custom_rate_per_km ?? null,
          driver_name: profile?.driver_name || driverName,
          phone: profile?.phone || "",
          car_type: profile?.car_type || "",
          car_model: profile?.car_model || "",
          car_color: profile?.car_color || "",
          license_number: profile?.license_number || "",
          profile_photo_url: profile?.profile_photo_url || ""
        },
        pricing: pricing || null
      }));
      fastTaxiVibrate("success");
      setLoggedIn(true);
      setScreen("home");
    } catch (error) {
      fastTaxiVibrate("error");
      Alert.alert("Login မအောင်မြင်ပါ", error.message || "Email နှင့် Password ကို စစ်ဆေးပါ။");
    }
  }

  async function register() {
    if (!driverName.trim() || !carNumber.trim() || !driver.trim() || !password.trim()) {
      Alert.alert("အကောင့်ဖွင့်ရန်", "ယာဉ်မောင်းအမည်၊ ယာဉ်နံပါတ်၊ အီးမေးလ်နှင့် စကားဝှက် ဖြည့်ပါ။");
      return;
    }
    if (password.length < 6) {
      Alert.alert("Password", "Password အနည်းဆုံး ၆ လုံး ရှိရပါမယ်။");
      return;
    }

    try {
      const { data, error } = await supabase.auth.signUp({
        email: driver.trim(),
        password,
        options: {
          data: {
            driver_name: driverName.trim(),
            car_number: carNumber.trim()
          }
        }
      });

      if (error) throw error;

      fastTaxiVibrate("success");
      setAuthMode("login");
      setPassword("");
      Alert.alert(
        "Register အောင်မြင်ပါပြီ",
        "သင့် Email ထဲကို အတည်ပြုလင့်ခ် ပို့ထားပါတယ်။ Email ကို အတည်ပြုပြီးမှ Login ဝင်ပါ။"
      );
    } catch (error) {
      fastTaxiVibrate("error");
      Alert.alert("Register မအောင်မြင်ပါ", error.message || "ထပ်မံကြိုးစားပါ။");
    }
  }

  if (!loggedIn) {
    return <SafeAreaView style={s.safe}>
      <StatusBar barStyle="light-content" backgroundColor="#080E19" />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={s.loginWrap}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{flexGrow:1,justifyContent:"center"}}>
          <View style={s.brandMark}><Text style={s.brandIcon}>N</Text></View>
          <Text style={s.brand}>Fast Taxi</Text>
          <Text style={s.subBrand}>DRIVER PORTAL</Text>
          <View style={s.loginCard}>
            <Text style={s.loginTitle}>{authMode === "login" ? "ပြန်လည်ကြိုဆိုပါတယ်" : "ယာဉ်မောင်းအကောင့် ဖွင့်ရန်"}</Text>
            <Text style={s.loginHint}>{authMode === "login" ? "ခရီးစဉ်များကို စီမံရန် Login ဝင်ပါ" : "ယာဉ်မောင်းအကောင့် အသစ်ဖွင့်ပါ"}</Text>

            {authMode === "register" && <>
              <Field label="ယာဉ်မောင်းအမည်" value={driverName} onChangeText={setDriverName} placeholder="Enter driver name" />
              <Field label="ယာဉ်နံပါတ်" value={carNumber} onChangeText={setCarNumber} placeholder="Enter car number" autoCapitalize="characters" />
            </>}
            <Field label="အီးမေးလ်" value={driver} onChangeText={setDriver} placeholder="Enter email address" keyboardType="email-address" autoCapitalize="none" />
            <Field label="စကားဝှက်" value={password} onChangeText={setPassword} placeholder="At least 6 characters" secureTextEntry autoCapitalize="none" />
            <Action title={authMode === "login" ? "ဝင်ရောက်ရန်" : "အကောင့်ဖွင့်ရန်"} onPress={authMode === "login" ? login : register} />
            <Action title={authMode === "login" ? "ယာဉ်မောင်းအသစ်လား။ အကောင့်ဖွင့်ရန်" : "Login စာမျက်နှာသို့ ပြန်သွားရန်"} secondary onPress={() => setAuthMode(authMode === "login" ? "register" : "login")} />
            <Text style={s.demoNote}>Secure account powered by Supabase</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>;
  }

  return <SafeAreaView style={s.safe}>
    <StatusBar barStyle="light-content" backgroundColor="#080E19" />
    <View style={s.topbar}>
      <View><Text style={s.brandSmall}>FAST TAXI</Text><Text style={s.screenTitle}>
        {screen === "home" ? "ပင်မစာမျက်နှာ" : screen === "history" ? "ခရီးစဉ်မှတ်တမ်း" : screen === "fare" ? "ယာဉ်မောင်းခ တွက်ရန်" : "ဆက်တင်များ"}
      </Text></View>
      <View style={{flexDirection:"row", alignItems:"center", gap:12}}>
        <View style={s.online}><View style={s.onlineDot}/><Text style={s.onlineText}>DRIVER</Text></View>
        <Pressable
          onPress={() => { if (fastTaxiButtonVibrationEnabled) Vibration.vibrate(20); setMoreMenuVisible(v => !v); }}
          style={{paddingHorizontal:14, paddingVertical:6}}
        >
          <Text style={{color:"#FFFFFF", fontSize:28, fontWeight:"bold"}}>⋮</Text>
        </Pressable>
      </View>
    </View>

    {moreMenuVisible && (
  <View style={{backgroundColor:"#111C2D", marginHorizontal:16, marginTop:8, marginBottom:4, padding:12, borderRadius:12, borderWidth:1, borderColor:"#26364D"}}>
    <Text style={{color:"#8FA6C5", fontSize:12, fontWeight:"bold", marginBottom:8}}>FAST TAXI MENU</Text>
    {[
      ["ပင်မစာမျက်နှာ", "home"],
      ["ခရီးစဉ်မှတ်တမ်း", "history"],
      ["ယာဉ်မောင်းခ တွက်ရန်", "fare"],
      ["ယာဉ်မောင်းဆက်တင်များ", "settings"]
    ].map(([label, target]) => (
      <Pressable key={target} onPress={() => { if (fastTaxiButtonVibrationEnabled) Vibration.vibrate(20); setScreen(target); setMoreMenuVisible(false); }} style={{paddingVertical:10, borderBottomWidth:1, borderBottomColor:"#26364D"}}>
        <Text style={{color:"#FFFFFF", fontSize:15}}>{label}</Text>
      </Pressable>
    ))}
    {userRole === "admin" && (
      <Pressable onPress={() => { if (fastTaxiButtonVibrationEnabled) Vibration.vibrate(20); setScreen("admin"); setMoreMenuVisible(false); }} style={{paddingVertical:10}}>
        <Text style={{color:"#F5C451", fontSize:15}}>အုပ်ချုပ်သူစနစ်</Text>
      </Pressable>
    )}
    {["ခရီးသည် App", "ခရီးသည်ခေါ်ယူမှု", "တိုက်ရိုက်တည်နေရာ", "စာတိုပေးပို့မှု", "ငွေစာရင်းနှင့် ငွေပေးချေမှု", "အစီရင်ခံစာ"].map(label => (
      <Pressable key={label} onPress={() => { if (fastTaxiButtonVibrationEnabled) Vibration.vibrate(20); setMoreMenuVisible(false); Alert.alert(label, "ဤအပိုင်းကို မကြာမီ ထည့်သွင်းမည်။"); }} style={{paddingVertical:10, borderBottomWidth:1, borderBottomColor:"#26364D"}}>
        <Text style={{color:"#9FB2CC", fontSize:15}}>{label} · မကြာမီ</Text>
      </Pressable>
    ))}
  </View>
)}
<ScrollView contentContainerStyle={s.content}>
      {screen === "home" && <>
        <View style={s.welcome}><Text style={s.welcomeSmall}>GOOD DAY,</Text><Text style={s.welcomeName}>{driverName}</Text>
          <Text style={s.welcomeCar}>Vehicle · {carNumber}</Text></View>
        <View style={s.heroCard}>
          <Text style={s.heroLabel}>FAST TAXI · FARE METER</Text>
          <Text style={s.heroAmount}>{money(total)} <Text style={s.currency}>ကျပ်</Text></Text>
          <Text style={s.heroFoot}>အခြေခံခ {money(baseFare)} ကျပ် · တစ်ကီလိုမီတာ {money(rate)} ကျပ်</Text>
          <Text style={s.heroFoot}>ခရီးအကွာအဝေး · {Number(distance || 0).toFixed(3)} KM</Text>
          <View style={s.speedPanel}>
            <View>
              <Text style={s.speedLabel}>CURRENT SPEED</Text>
              <Text style={s.speedHint}>LIVE GPS SPEED</Text>
            </View>
            <Text style={s.speedValue}>{currentSpeed} <Text style={s.speedUnit}>KM/H</Text></Text>
          </View>
          <Action title={activeTrip ? "ခရီးပြီးဆုံး၍ သိမ်းရန်" : "ခရီးစတင်ရန်"} onPress={activeTrip ? finishTrip : beginTrip}/>
        </View>

        <Section title="GPS STATUS · လက်ရှိတည်နေရာ">
          <View style={s.gpsLine}><View style={[s.onlineDot, {backgroundColor: gpsStatus.includes("တည်နေရာ") ? "#2BD6A4" : "#EAA64B"}]}/><Text style={s.gpsText}>{gpsStatus}</Text></View>
          <Action title="လက်ရှိ GPS တည်နေရာ ရယူရန်" onPress={startGPS}/>
          {activeTrip && <Action title="GPS တည်နေရာ အသစ်ယူရန်" secondary onPress={addGPSPoint}/>}
          {coords && <Text style={s.coords}>{coords.latitude.toFixed(6)}, {coords.longitude.toFixed(6)}</Text>}
        </Section>
        <Section title="LIVE NAVIGATION · GPS MAP">
          <Pressable
            onPress={() => {
              setMapReady(false);
              setMapLoadError(false);
              setShowNativeMapTest(value => !value);
            }}
            style={{ backgroundColor: "#26364D", padding: 12, marginBottom: 10, borderRadius: 10 }}
          >
            <Text style={{ color: "#F5C400", textAlign: "center", fontWeight: "bold" }}>
              {showNativeMapTest ? "မူရင်း Map ပြန်ကြည့်ရန်" : (offlineMapPath ? "Myanmar Offline Map ဖွင့်ရန်" : "Native Map စမ်းသပ်ရန်")}
            </Text>
          </Pressable>
          <Pressable
            onPress={importOfflineMap}
            style={{ backgroundColor: "#173B35", padding: 12, marginBottom: 10, borderRadius: 10 }}
          >
            <Text style={{ color: "#32D69A", textAlign: "center", fontWeight: "bold" }}>
              Myanmar Offline Map ထည့်ရန်
            </Text>
            <Text style={{ color: "#FFFFFF", textAlign: "center", fontSize: 11, marginTop: 4 }}>
              {offlineMapStatus}
            </Text>
          </Pressable>
          {mapLoadError && (
          <Pressable
            onPress={() => {
              setMapReady(false);
              setMapLoadError(false);
              setMapReloadKey(value => value + 1);
            }}
            style={{ backgroundColor: "#26364D", padding: 12, marginBottom: 8, borderRadius: 10 }}
          >
            <Text style={{ color: "#FFFFFF", textAlign: "center", fontWeight: "bold" }}>မြေပုံပြန်ဖွင့်ရန် နှိပ်ပါ ↻</Text>
          </Pressable>
        )}
        <View ref={mapCaptureRef} collapsable={false} style={{ width: "100%", backgroundColor: "#080D18", borderRadius: 16, overflow: "hidden" }}>
          {showNativeMapTest ? (
            <NativeOfflineMap
              offlineMapPath={offlineMapPath}
              coords={coords}
              pickup={pickup}
              stops={stops}
              destination={destination}
              activeTrip={activeTrip}
              onMapReady={() => {
                setMapReady(true);
                setMapLoadError(false);
                console.log("Fast Taxi Native Map Ready");
              }}
              onMapError={() => {
                setMapReady(false);
                setMapLoadError(true);
                console.warn("Fast Taxi Native Map Load Error");
              }}
            />
          ) : (
          <WebView
            key={mapReloadKey}
            ref={mapWebViewRef}
            originWhitelist={["*"]}
            source={{ html: mapHtml }}
            javaScriptEnabled
            domStorageEnabled
            onMessage={(event) => {
              try {
                const message = JSON.parse(event.nativeEvent.data);
                if (message.type === "MAP_READY") {
                  setMapReady(true);
                  setMapLoadError(false);
                  setTimeout(() => {
                    mapWebViewRef.current?.injectJavaScript(
                      "if(window.invalidateFastTaxiMap) window.invalidateFastTaxiMap(); true;"
                    );
                  }, 500);
                  console.log("Fast Taxi Map Ready. Rotation:", message.rotation);
                } else if (message.type === "RECEIPT_MAP_READY") {
                  const pending = receiptMapReadyRef.current;
                  if (pending) {
                    receiptMapReadyRef.current = null;
                    pending.resolve();
                  }
                } else if (message.type === "RECEIPT_MAP_ERROR") {
                  const pending = receiptMapReadyRef.current;
                  if (pending) {
                    receiptMapReadyRef.current = null;
                    pending.reject(new Error(message.message || "Receipt map error"));
                  }
                } else if (message.type === "MAP_ERROR") {
                  setMapReady(false);
                  setMapLoadError(true);
                  console.warn("Fast Taxi Map:", message.message);
                }
              } catch (error) {
                console.warn("Map message error:", error);
              }
            }}
            onError={(event) => {
              setMapReady(false);
              setMapLoadError(true);
              setGpsStatus("မြေပုံချိတ်ဆက်မှု အမှား");
              console.warn("Fast Taxi Map WebView error:", event.nativeEvent?.description);
            }}
            onHttpError={(event) => {
              console.warn("Fast Taxi Map HTTP error:", event.nativeEvent?.statusCode);
            }}
            onLoad={() => {
              if (coords) {
                mapWebViewRef.current?.injectJavaScript(
                  `window.updateFastTaxiLocation(${coords.latitude}, ${coords.longitude}); window.updateFastTaxiRoute(${coords.latitude}, ${coords.longitude}); true;`
                );
              }
            }}
            style={{ height: 320, width: "100%", backgroundColor: "#080D18" }}
          />
          )}
          </View>
        </Section>
        <Section title="ခရီးစဉ်အချက်အလက်">
          <Field label="ခရီးစတင်နေရာ" value={pickup} onChangeText={setPickup}/>
          <Field label="ခရီးဆုံးနေရာ" value={destination} onChangeText={setDestination} placeholder="Enter destination"/>
          {stops.map((stop, index) => (
            <View key={index}>
              <Field
                label={`မှတ်တိုင် ${index + 1}`}
                value={stop}
                onChangeText={value => setStops(old => old.map((item, i) => i === index ? value : item))}
                placeholder="မှတ်တိုင်လိပ်စာ ရိုက်ထည့်ပါ"
              />
              <Action
                title={`မှတ်တိုင် ${index + 1} ဖျက်ရန်`}
                secondary
                danger
                onPress={() => setStops(old => old.filter((_, i) => i !== index))}
              />
            </View>
          ))}
          <Action
            title="+ မှတ်တိုင်ထည့်ရန်"
            secondary
            onPress={() => setStops(old => [...old, ""])}
          />
          <Field label="ခရီးအကွာအဝေး (ကီလိုမီတာ)" value={distance} onChangeText={setDistance} keyboardType="decimal-pad"/>
          <Text style={s.muted}>GPS points are collected when you tap Update GPS Point. Continuous background tracking is not enabled in this prototype.</Text>
        </Section>
        {activeTrip ? <Action title="ခရီးပြီးဆုံး၍ သိမ်းရန်" onPress={finishTrip}/> : <Action title="ခရီးစတင်ရန်" onPress={beginTrip}/>}


<Section title="နောက်ဆုံးခရီးစဉ်">
          {history.length ? <View><Text style={s.itemMain}>{history[0].pickup} → {history[0].destination}</Text><Text style={s.muted}>{history[0].endTime}</Text><Text style={s.amountSmall}>{money(history[0].total)} ကျပ်</Text></View>
          : <Text style={s.muted}>No trips saved yet. Start a trip to create your first record.</Text>}
        </Section>
      </>}

      {screen === "fare" && <>
        <View style={s.heroCard}><Text style={s.heroLabel}>TOTAL FARE</Text><Text style={s.heroAmount}>{money(total)} <Text style={s.currency}>ကျပ်</Text></Text><Text style={s.heroFoot}>Calculated automatically</Text></View>
        <Section title="ယာဉ်မောင်းခ အချက်အလက်">
          <Field label="ခရီးအကွာအဝေး (ကီလိုမီတာ)" value={distance} onChangeText={setDistance} keyboardType="decimal-pad"/>
          <Field label="အခြေခံခ (ကျပ်)" value={baseFare} onChangeText={setBaseFare} keyboardType="numeric"/>
          <Field label="တစ်ကီလိုမီတာနှုန်း (ကျပ်)" value={rate} onChangeText={setRate} keyboardType="numeric"/>
          <View style={s.breakdown}>
            <Text style={s.breakLabel}>{timeLabel}</Text>
            <Text style={s.breakValue}>{money(timeSurcharge)} ကျပ်</Text>
          </View>
          <Section title="🌅🌙 မနက် / ည အပိုကြေးဇယား">
            <View style={s.breakdown}><Text style={s.breakLabel}>🌅 မနက် ၄:၀၀ – ၅:၀၀</Text><Text style={s.breakValue}>၃,၀၀၀ ကျပ်</Text></View>
            <View style={s.breakdown}><Text style={s.breakLabel}>🌄 မနက် ၅:၀၀ – ၆:၀၀</Text><Text style={s.breakValue}>၂,၀၀၀ ကျပ်</Text></View>
            <View style={s.breakdown}><Text style={s.breakLabel}>🌙 ည ၈:၀၀ – ၉:၀၀</Text><Text style={s.breakValue}>၁,၀၀၀ ကျပ်</Text></View>
            <View style={s.breakdown}><Text style={s.breakLabel}>🌙 ည ၉:၀၀ – ၁၀:၀၀</Text><Text style={s.breakValue}>၃,၀၀၀ ကျပ်</Text></View>
            <View style={s.breakdown}><Text style={s.breakLabel}>🌙 ည ၁၀:၀၀ – ၁၁:၀၀</Text><Text style={s.breakValue}>၄,၀၀၀ ကျပ်</Text></View>
            <View style={s.breakdown}><Text style={s.breakLabel}>🌃 ည ၁၁:၀၀ – မနက် ၄:၀၀</Text><Text style={s.breakValue}>၄,၀၀၀ ကျပ်</Text></View>
          </Section>
          {userRole === "driver" && <>
            <Text style={s.muted}>Admin သတ်မှတ်ထားသော အခြေခံခ ကန့်သတ်ချက် - {money(minBaseFare)} မှ {money(maxBaseFare)} ကျပ်</Text>
            <Text style={s.muted}>တစ်ကီလိုမီတာနှုန်း ကန့်သတ်ချက် - {money(minRate)} မှ {money(maxRate)} ကျပ်</Text>
            <Action title="ကိုယ်ပိုင်နှုန်းထား သိမ်းရန်" onPress={saveDriverPricing}/>
          </>}
          <View style={s.breakdown}><Text style={s.breakLabel}>Base fare</Text><Text style={s.breakValue}>{money(baseFare)} ကျပ်</Text></View>
          <View style={s.breakdown}><Text style={s.breakLabel}>Distance fare</Text><Text style={s.breakValue}>{money((Number(distance)||0)*(Number(rate)||0))} ကျပ်</Text></View>
          <View style={s.breakdownTotal}><Text style={s.breakTotalLabel}>TOTAL</Text><Text style={s.breakTotalValue}>{money(total)} ကျပ်</Text></View>
        </Section>
      </>}

      {screen === "history" && <>
        <Section title={`SAVED TRIPS · ${history.length}`}>
          <Action
            title={`အွန်လိုင်းသို့ ပြန်တင်ရန် (${history.filter(t => t.syncStatus === "pending").length})`}
            onPress={syncPendingTrips}
          />
          {history.length === 0 ? <Text style={s.muted}>No trip history yet.</Text> : history.map((t) =>
            <Pressable key={t.id} style={s.historyItem} onPress={() => {
              fastTaxiVibrate("tap");
              setSelectedTrip(t);
              setScreen("receipt");
            }}>
              <View style={s.historyTop}><Text style={s.itemMain}>{t.distanceKm} km trip</Text><Text style={s.amountSmall}>{money(t.total)} ကျပ်</Text></View>
              <Text style={s.muted}>{t.pickup} → {t.destination}</Text>
              <Text style={s.historyMeta}>{t.endTime} · {t.carNumber}</Text>
              <Text style={s.historyMeta}>
                {t.syncStatus === "synced" ? "☁️ Online သိမ်းပြီး" : t.syncStatus === "pending" ? "⏳ Online မတင်ရသေး" : "အဟောင်းမှတ်တမ်း · Sync အခြေအနေမသိ"}
              </Text>
              <Text style={{color:"#2BD6A4", marginTop:8, fontWeight:"bold"}}>Receipt အသေးစိတ် ကြည့်ရန် ›</Text>
            </Pressable>
          )}
        </Section>
      </>}

      {screen === "receipt" && selectedTrip && <>
        <Section title="TRIP RECEIPT">
          <Text style={s.itemMain}>FAST TAXI · ခရီးစဉ်ပြေစာ</Text>
          <View style={s.breakdown}><Text style={s.breakLabel}>ယာဉ်မောင်း</Text><Text style={s.breakValue}>{selectedTrip.driver || "မသိရှိပါ"}</Text></View>
          <View style={s.breakdown}><Text style={s.breakLabel}>ယာဉ်နံပါတ်</Text><Text style={s.breakValue}>{selectedTrip.carNumber || "မသိရှိပါ"}</Text></View>
          <View style={s.breakdown}><Text style={s.breakLabel}>စတင်ချိန်</Text><Text style={s.breakValue}>{selectedTrip.startTime || "မသိရှိပါ"}</Text></View>
          <View style={s.breakdown}><Text style={s.breakLabel}>ပြီးဆုံးချိန်</Text><Text style={s.breakValue}>{selectedTrip.endTime || "မသိရှိပါ"}</Text></View>
          <View style={s.breakdown}><Text style={s.breakLabel}>စတင်နေရာ</Text><Text style={s.breakValue}>{selectedTrip.pickup || "မသိရှိပါ"}</Text></View>
          <View style={s.breakdown}><Text style={s.breakLabel}>ဆုံးနေရာ</Text><Text style={s.breakValue}>{selectedTrip.destination || "မသိရှိပါ"}</Text></View>
          <View style={s.breakdown}><Text style={s.breakLabel}>ခရီးအကွာအဝေး</Text><Text style={s.breakValue}>{Number(selectedTrip.distanceKm || 0).toFixed(3)} KM</Text></View>
          <View style={s.breakdown}><Text style={s.breakLabel}>အခြေခံခ</Text><Text style={s.breakValue}>{money(selectedTrip.baseFare || 0)} ကျပ်</Text></View>
          <View style={s.breakdown}><Text style={s.breakLabel}>အချိန်ပိုကြေး</Text><Text style={s.breakValue}>{money(selectedTrip.timeSurcharge || 0)} ကျပ်</Text></View>
          <View style={s.breakdown}><Text style={s.breakLabel}>တစ်ကီလိုမီတာနှုန်း</Text><Text style={s.breakValue}>{money(selectedTrip.ratePerKm || 0)} ကျပ်</Text></View>
          <View style={s.breakdownTotal}><Text style={s.breakTotalLabel}>TOTAL FARE</Text><Text style={s.breakTotalValue}>{money(selectedTrip.total || 0)} ကျပ်</Text></View>
          {(selectedTrip.stops || []).map((stop, index) => (
            <View key={`receipt-stop-${index}`} style={s.breakdown}>
              <Text style={s.breakLabel}>အလယ်မှတ်တိုင် {index + 1}</Text>
              <Text style={s.breakValue}>{typeof stop === "string" ? stop : (stop?.address || stop?.name || "မသိရှိပါ")}</Text>
            </View>
          ))}
          {selectedTrip.mapImageUri ? (
            <Image
              source={{ uri: selectedTrip.mapImageUri }}
              style={{ width: "100%", height: 360, borderRadius: 12, marginVertical: 12, backgroundColor: "#111827" }}
              resizeMode="contain"
            />
          ) : (
            <Text style={s.muted}>ဤခရီးစဉ်တွင် မြေပုံပုံ မရှိသေးပါ။</Text>
          )}
          <Text style={s.muted}>GPS လမ်းကြောင်းမှတ်တမ်း · {(selectedTrip.route || []).length} points</Text>
          <Action title="PDF သိမ်းရန်" onPress={() => handleReceiptAction(selectedTrip, "save")} />
          <Action title="PDF Share လုပ်ရန်" onPress={() => handleReceiptAction(selectedTrip, "share")} />
          <Action title="Print ထုတ်ရန်" onPress={() => handleReceiptAction(selectedTrip, "print")} />
          <Action title="History သို့ ပြန်သွားရန်" onPress={() => setScreen("history")}/>
        </Section>
      </>}

      {screen === "admin" && userRole === "admin" && <>
        <Section title="စီမံခန့်ခွဲသူ Dashboard">
          <Text style={s.muted}>Fast Taxi · Admin အကောင့်</Text>
          <Text style={s.itemMain}>မူလ ယာဉ်မောင်းခနှုန်းထားများ</Text>
          <Field label="အခြေခံခ (ကျပ်)" value={baseFare} onChangeText={setBaseFare} keyboardType="numeric"/>
          <Field label="တစ်ကီလိုမီတာနှုန်း (ကျပ်)" value={rate} onChangeText={setRate} keyboardType="numeric"/>
          <Text style={s.itemMain}>အခြေခံခ ကန့်သတ်ချက်</Text>
          <Field label="အနည်းဆုံး အခြေခံခ (ကျပ်)" value={minBaseFare} onChangeText={setMinBaseFare} keyboardType="numeric"/>
          <Field label="အများဆုံး အခြေခံခ (ကျပ်)" value={maxBaseFare} onChangeText={setMaxBaseFare} keyboardType="numeric"/>
          <Text style={s.itemMain}>တစ်ကီလိုမီတာနှုန်း ကန့်သတ်ချက်</Text>
          <Field label="အနည်းဆုံးနှုန်း (ကျပ်)" value={minRate} onChangeText={setMinRate} keyboardType="numeric"/>
          <Field label="အများဆုံးနှုန်း (ကျပ်)" value={maxRate} onChangeText={setMaxRate} keyboardType="numeric"/>
          <Action title="နှုန်းထားများ သိမ်းရန်" onPress={savePricing}/>

          <Section title="Driver Support တောင်းဆိုချက်များ">
            <Text style={s.muted}>
              ယာဉ်မောင်းများ ပေးပို့ထားသော အကူအညီတောင်းခံချက်များ
            </Text>
            <Action
              title={adminSupportLoading ? "ဖတ်ရှုနေပါသည်..." : "Support စာရင်း ပြန်ဖတ်ရန်"}
              onPress={loadAdminSupportRequests}
            />
            {adminSupportRequests.length === 0 ? (
              <Text style={s.muted}>
                {adminSupportLoading ? "စာရင်းဖတ်နေပါသည်..." : "တောင်းဆိုချက် မရှိသေးပါ။"}
              </Text>
            ) : adminSupportRequests.map((item) => (
              <View key={item.id} style={s.historyItem}>
                <Text style={s.itemMain}>{item.category}</Text>
                <Text style={s.muted}>Driver: {item.driver_email || "မသိရှိပါ"}</Text>
                <Text style={s.muted}>{item.message}</Text>
                <Text style={s.historyMeta}>
                  {item.created_at ? new Date(item.created_at).toLocaleString() : ""}
                </Text>
                <Text style={s.itemMain}>
                  လက်ရှိအခြေအနေ: {item.status || "pending"}
                </Text>
                <Action
                  title="Pending"
                  secondary
                  onPress={() => updateAdminSupportStatus(item.id, "pending")}
                />
                <Action
                  title="In Progress"
                  secondary
                  onPress={() => updateAdminSupportStatus(item.id, "in_progress")}
                />
                <Action
                  title="Resolved"
                  secondary
                  onPress={() => updateAdminSupportStatus(item.id, "resolved")}
                />
                  <Text style={s.itemMain}>Admin မှ ပြန်စာပို့ရန်</Text>
                  <TextInput
                    value={adminReplyDrafts[item.id] || ""}
                    onChangeText={(value) =>
                      setAdminReplyDrafts(prev => ({ ...prev, [item.id]: value }))
                    }
                    multiline
                    placeholder="ယာဉ်မောင်းထံ ပြန်ပြောလိုသော စာရေးပါ..."
                    placeholderTextColor="#68758B"
                    style={[s.input, { minHeight: 80, paddingTop: 12 }]}
                  />
                  <Action
                    title="ပြန်စာပို့ရန်"
                    onPress={() => sendAdminReply(item.id)}
                  />
                  {item.admin_reply ? (
                    <Text style={s.muted}>နောက်ဆုံးပို့ထားသော ပြန်စာ: {item.admin_reply}</Text>
                  ) : null}

              </View>
            ))}
          </Section>

          <Section title="Driver Management · ယာဉ်မောင်းစီမံခန့်ခွဲမှု">
            <Text style={s.muted}>
              ယာဉ်မောင်းအားလုံး၏ အကောင့်အခြေအနေကို စီမံနိုင်ပါသည်။
            </Text>
            <Action
              title="ယာဉ်မောင်းစာရင်း ပြန်ဖတ်ရန်"
              secondary
              onPress={loadGroupDrivers}
            />
            {groupDrivers.length === 0 ? (
              <Text style={s.muted}>ယာဉ်မောင်းစာရင်း မရှိသေးပါ။</Text>
            ) : groupDrivers.map((item) => (
              <View key={item.user_id} style={s.historyItem}>
                {item.profile_photo_url ? (
                  <Image
                    source={{ uri: item.profile_photo_url }}
                    style={{ width: 100, height: 100, borderRadius: 50, marginBottom: 10 }}
                    resizeMode="cover"
                  />
                ) : null}
                <Text style={s.itemMain}>
                  {item.driver_name || item.email || item.user_id}
                </Text>
                <Text style={s.muted}>
                  ဖုန်း: {item.phone || "မရှိသေးပါ"}
                </Text>
                <Text style={s.muted}>
                  ကားနံပါတ်: {item.car_number || "မရှိသေးပါ"}
                </Text>
                <Text style={s.muted}>
                  အီးမေးလ်: {item.email || "မရှိသေးပါ"}
                </Text>
                <Text style={s.muted}>
                  NRC: {item.nrc_number || "မရှိသေးပါ"}
                </Text>
                <Text style={s.muted}>
                  နေရပ်လိပ်စာ: {item.address || "မရှိသေးပါ"}
                </Text>
                <Text style={s.muted}>
                  ယာဉ်အမျိုးအစား: {item.car_type || "မရှိသေးပါ"}
                </Text>
                <Text style={s.muted}>
                  ကားမော်ဒယ်: {item.car_model || "မရှိသေးပါ"}
                </Text>
                <Text style={s.muted}>
                  ကားအရောင်: {item.car_color || "မရှိသေးပါ"}
                </Text>
                <Text style={s.muted}>
                  ယာဉ်မောင်းလိုင်စင်: {item.license_number || "မရှိသေးပါ"}
                </Text>
                <Text style={s.itemMain}>
                  အခြေအနေ: {item.status === "suspended" ? "Suspended" : "Active"}
                </Text>
                {item.status === "suspended" ? (
                  <Action
                    title="Active ပြန်ဖွင့်ရန်"
                    onPress={() => updateDriverStatus(item.user_id, "active")}
                  />
                ) : (
                  <Action
                    title="Suspended လုပ်ရန်"
                    secondary
                    onPress={() => updateDriverStatus(item.user_id, "suspended")}
                  />
                )}
              </View>
            ))}
          </Section>

          <Section title="Driver Group စီမံခန့်ခွဲမှု">
            <Field label="Group အမည်" value={driverGroupName}
              onChangeText={setDriverGroupName}
              placeholder="ဥပမာ - Yangon Group" />
            <Field label="Group အကြောင်းအရာ"
              value={driverGroupDescription}
              onChangeText={setDriverGroupDescription}
              placeholder="ဖော်ပြချက် (မဖြည့်လည်းရသည်)" />
            <Action title="Group အသစ် ဖန်တီးရန်"
              onPress={createDriverGroup} />
            <Action
              title={driverGroupsLoading ? "ဖတ်ရှုနေပါသည်..." : "Group နှင့် ယာဉ်မောင်းစာရင်း ပြန်ဖတ်ရန်"}
              secondary
              onPress={async () => {
                await loadDriverGroups();
                await loadGroupDrivers();
              }}
            />
            <Text style={s.itemMain}>Group စာရင်း</Text>
            {driverGroups.length === 0 ? (
              <Text style={s.muted}>Group မရှိသေးပါ။</Text>
            ) : driverGroups.map((item) => (
              <View key={item.id} style={s.historyItem}>
                <Text style={s.itemMain}>{item.name}</Text>
                {!!item.description && <Text style={s.muted}>{item.description}</Text>}
                <Action
              title={selectedGroupId === item.id ? "ရွေးချယ်ထားသော Group" : "ဒီ Group ကို ရွေးရန်"}
              secondary
              onPress={() => {
                setSelectedGroupId(item.id);
                setEditGroupName(item.name || "");
                setEditGroupDescription(item.description || "");
                loadGroupMembers(item.id);
              }}
            />
            {selectedGroupId === item.id && (
              <>
                <Field label="Group အမည် ပြင်ရန်" value={editGroupName} onChangeText={setEditGroupName} />
                <Field label="Group အကြောင်းအရာ ပြင်ရန်" value={editGroupDescription} onChangeText={setEditGroupDescription} />
                <Action title="Group အချက်အလက် သိမ်းရန်" onPress={saveDriverGroup} />
                <Action title="ဒီ Group ကို ဖျက်ရန်" secondary onPress={() => confirmDeleteDriverGroup(item.id, item.name)} />
              </>
            )}
              </View>
            ))}
            <Text style={s.itemMain}>ယာဉ်မောင်းများ</Text>
            {!selectedGroupId ? (
              <Text style={s.muted}>အရင်ဆုံး Group တစ်ခု ရွေးပါ။</Text>
            ) : groupDrivers.length === 0 ? (
              <Text style={s.muted}>ယာဉ်မောင်းစာရင်း မရှိသေးပါ။ ပြန်ဖတ်ပါ။</Text>
            ) : groupDrivers.map((item) => {
              const isMember = groupMembers.some(
                (member) => member.user_id === item.user_id
              );
              return (
                <View key={item.user_id} style={s.historyItem}>
                  <Text style={s.itemMain}>
                    {item.driver_name || item.email || item.user_id}
                  </Text>
                  <Text style={s.muted}>
                    ကားနံပါတ်: {item.car_number || "မရှိသေးပါ"}
                  </Text>
                  <Action
                    title={isMember ? "Group မှ ဖယ်ရန်" : "Group ထဲ ထည့်ရန်"}
                    secondary
                    onPress={() => toggleDriverGroupMember(item.user_id)}
                  />
                </View>
              );
            })}
          </Section>
        </Section>
      </>}

      {screen === "settings" && <>
        <Section title="ယာဉ်မောင်း ကိုယ်ရေးအချက်အလက်">
          <Field label="ယာဉ်မောင်းအမည်" value={driverName} onChangeText={setDriverName}/>
          <Field label="ဖုန်းနံပါတ်" value={profilePhone} onChangeText={setProfilePhone} keyboardType="phone-pad"/>
          <Field label="အီးမေးလ် (Login အကောင့်)" value={driver} keyboardType="email-address" autoCapitalize="none"/>
          <Field label="မှတ်ပုံတင် (NRC)" value={profileNrc} onChangeText={setProfileNrc}/>
          <Field label="နေရပ်လိပ်စာ" value={profileAddress} onChangeText={setProfileAddress}/>
        </Section>
        <Section title="ယာဉ်အချက်အလက်">
          <Field label="ယာဉ်နံပါတ်" value={carNumber} onChangeText={setCarNumber} autoCapitalize="characters"/>
          <Field label="ယာဉ်အမျိုးအစား" value={carType} onChangeText={setCarType}/>
          <Field label="ယာဉ်မော်ဒယ်" value={carModel} onChangeText={setCarModel}/>
          <Field label="ယာဉ်အရောင်" value={carColor} onChangeText={setCarColor}/>
          <Field label="ယာဉ်မောင်းလိုင်စင်နံပါတ်" value={licenseNumber} onChangeText={setLicenseNumber}/>
          <Field label="Profile ဓာတ်ပုံ URL (ရှိလျှင်)" value={profilePhotoUrl} onChangeText={setProfilePhotoUrl} autoCapitalize="none"/>
          <Text style={s.muted}>အချက်အလက်များကို သင့်အကောင့်နှင့် ချိတ်ဆက်ထားသော Database ထဲ သိမ်းပါမည်။</Text>
          <Action title="ကိုယ်ရေးအချက်အလက် သိမ်းရန်" onPress={saveDriverProfile}/>
        </Section>
        <Section title="အသိပေးချက် ဆက်တင်များ">
          {[
            ["ခရီးစဉ်အသစ် အသိပေးချက်", notifyNewRide, setNotifyNewRide],
            ["ငွေပေးချေမှု အသိပေးချက်", notifyPayment, setNotifyPayment],
            ["Admin ကြေညာချက်", notifyAnnouncement, setNotifyAnnouncement],
            ["အသိပေးချက် အသံ", notifySound, setNotifySound],
            ["တုန်ခါမှု", notifyVibration, setNotifyVibration]
          ].map(([label, value, setter]) => (
            <View key={label} style={{flexDirection:"row", justifyContent:"space-between", alignItems:"center", paddingVertical:10}}>
              <Text style={s.itemMain}>{label}</Text>
              <Switch value={value} onValueChange={setter} />
            </View>
          ))}
          <Action title="အသိပေးချက် ဆက်တင်များ သိမ်းရန်" onPress={saveNotificationSettings}/>
        </Section>
        <Section title="အကောင့်နှင့် လုံခြုံရေး">
          <Text style={s.muted}>Signed in as {driver}. Supabase အကောင့်ဖြင့် ဝင်ထားပါသည်။</Text>
          <Field label="Password အသစ် (အနည်းဆုံး ၆ လုံး)" value={newPassword} onChangeText={setNewPassword} secureTextEntry autoCapitalize="none"/>
          <Field label="Password အသစ် ထပ်ဖြည့်ပါ" value={confirmNewPassword} onChangeText={setConfirmNewPassword} secureTextEntry autoCapitalize="none"/>
          <Action title="Password အသစ် ပြောင်းရန်" onPress={changePassword}/>

          <Action title="အကောင့်မှ ထွက်ရန်" danger onPress={async () => {
            const { error } = await supabase.auth.signOut();
            if (error) {
              Alert.alert("ထွက်မရပါ", error.message);
              return;
            }
            await AsyncStorage.removeItem(PROFILE_CACHE_KEY);
            setLoggedIn(false);
            setUserRole("driver");
            setPassword("");
            setDriver("");
            setDriverName("ယာဉ်မောင်း");
            setCarNumber("");
          }}/>
        </Section>
        <Section title="Admin နှင့် အကူအညီ">
          <Text style={s.muted}>အကူအညီလိုအပ်ပါက အောက်ပါအမျိုးအစားကို ရွေးပြီး Admin ထံ ပေးပို့နိုင်ပါသည်။</Text>
          {["အထွေထွေ အကူအညီ", "ငွေပေးချေမှု ပြဿနာ", "ခရီးစဉ် ပြဿနာ", "အကောင့် ပြဿနာ", "အခြား"].map(item => (
            <Pressable
              key={item}
              onPress={() => { fastTaxiVibrate("tap"); setSupportCategory(item); }}
              style={{
                padding: 12,
                marginTop: 7,
                borderRadius: 8,
                backgroundColor: supportCategory === item ? "#174A36" : "#202B3B",
                borderWidth: 1,
                borderColor: supportCategory === item ? "#35C98A" : "#39465A"
              }}>
              <Text style={s.itemMain}>{supportCategory === item ? "✓ " : ""}{item}</Text>
            </Pressable>
          ))}
          <Text style={s.fieldLabel}>ပြဿနာအကြောင်းအရာ</Text>
          <TextInput
            value={supportMessage}
            onChangeText={setSupportMessage}
            multiline
            numberOfLines={5}
            textAlignVertical="top"
            placeholder="မေးမြန်းလိုသည်များ သို့မဟုတ် တိုင်ကြားချက်ကို ရေးပါ..."
            placeholderTextColor="#68758B"
            style={[s.input, { minHeight: 110, paddingTop: 12 }]}
          />
          <Action
            title={supportSending ? "ပေးပို့နေပါသည်..." : "Admin ထံ ပေးပို့ရန်"}
            onPress={submitSupportRequest}
          />

          <Section title="မိမိပေးပို့ထားသော တောင်းဆိုချက်များ">
            <Action
              title={mySupportLoading ? "ဖတ်ရှုနေပါသည်..." : "တောင်းဆိုချက် အခြေအနေ ပြန်စစ်ရန်"}
              secondary
              onPress={loadMySupportRequests}
            />
            {mySupportRequests.length === 0 ? (
              <Text style={s.muted}>
                {mySupportLoading ? "ဖတ်ရှုနေပါသည်..." : "တောင်းဆိုချက် မရှိသေးပါ။"}
              </Text>
            ) : mySupportRequests.map((item) => (
              <View key={item.id} style={s.historyItem}>
                <Text style={s.itemMain}>{item.category}</Text>
                <Text style={s.muted}>{item.message}</Text>
                <Text style={s.historyMeta}>
                  {item.created_at ? new Date(item.created_at).toLocaleString() : ""}
                </Text>
                <Text style={s.itemMain}>
                  အခြေအနေ: {item.status === "resolved" ? "ဖြေရှင်းပြီး" :
                    item.status === "in_progress" ? "လုပ်ဆောင်နေဆဲ" : "စောင့်ဆိုင်းနေဆဲ"}
                </Text>
                {item.admin_reply ? (
                  <Text style={s.muted}>Admin ပြန်စာ: {item.admin_reply}</Text>
                ) : (
                  <Text style={s.muted}>Admin မှ ပြန်စာမပို့ရသေးပါ။</Text>
                )}
              </View>
            ))}
          </Section>

        </Section>
        <Section title="အခြား ဆက်တင်များ">
          <View style={{paddingVertical: 10}}>
            <Text style={s.itemMain}>Fast Taxi App Version</Text>
            <Text style={s.muted}>Version {require("./app.json").expo.version}</Text>
          </View>
          <Action
            title="အသုံးပြုမှု စည်းကမ်းချက်များ"
            secondary
            onPress={() => Alert.alert(
              "အသုံးပြုမှု စည်းကမ်းချက်များ",
              "Fast Taxi ကို အသုံးပြုရာတွင် မှန်ကန်သော ကိုယ်ရေးအချက်အလက်နှင့် ယာဉ်အချက်အလက်များ ပေးသွင်းရပါမည်။ ခရီးစဉ်နှင့် ငွေပေးချေမှုဆိုင်ရာ စည်းကမ်းချက်များကို Admin မှ သတ်မှတ်ပေးမည်ဖြစ်ပါသည်။ ဤစာသားသည် မူဝါဒအပြည့်အစုံ မဟုတ်သေးပါ။"
            )}
          />
          <Action
            title="ကိုယ်ရေးအချက်အလက် မူဝါဒ"
            secondary
            onPress={() => Alert.alert(
              "ကိုယ်ရေးအချက်အလက် မူဝါဒ",
              "Fast Taxi သည် အကောင့်၊ ယာဉ်မောင်းနှင့် ခရီးစဉ်ဆိုင်ရာ အချက်အလက်များကို ဝန်ဆောင်မှုပေးရန် အသုံးပြုပါသည်။ အချက်အလက်အသုံးပြုမှုနှင့် သိမ်းဆည်းမှုဆိုင်ရာ မူဝါဒအပြည့်အစုံကို Admin မှ အတည်ပြုပြီး ထည့်သွင်းရန် လိုအပ်ပါသည်။"
            )}
          />
        </Section>
      </>}
    </ScrollView>

    <View style={s.nav}>
      {[
        ["home","⌂","ပင်မ"],["history","▤","ခရီးစဉ်"],["fare","៛","ယာဉ်မောင်းခ"],
        ...(userRole === "admin" ? [["admin","⚙","စီမံခန့်ခွဲမှု"]] : []),
        ["settings","⚙","အခြား"]
      ].map(([key, icon, label]) => <Pressable key={key} style={s.navItem} onPress={() => { if (fastTaxiButtonVibrationEnabled) Vibration.vibrate(20); setScreen(key); }}>
        <Text style={[s.navIcon, screen === key && s.navActive]}>{icon}</Text>
        <Text style={[s.navLabel, screen === key && s.navActive]}>{label}</Text>
      </Pressable>)}
    </View>
  </SafeAreaView>;
}

const s = StyleSheet.create({
  safe:{flex:1,backgroundColor:"#080D18"},
  content:{padding:16,paddingBottom:30},
  topbar:{backgroundColor:"#0A1020",paddingHorizontal:20,paddingTop:12,paddingBottom:16,flexDirection:"row",alignItems:"center",justifyContent:"space-between",borderBottomWidth:1,borderBottomColor:"#1B2A40"},
  brandSmall:{color:"#FFC928",fontSize:10,fontWeight:"900",letterSpacing:3},
  screenTitle:{color:"#F4F7FC",fontSize:22,fontWeight:"800",marginTop:4},
  online:{flexDirection:"row",alignItems:"center",backgroundColor:"#292313",paddingHorizontal:10,paddingVertical:7,borderRadius:20},
  onlineDot:{width:7,height:7,borderRadius:5,backgroundColor:"#FFC928",marginRight:7},
  onlineText:{fontSize:9,color:"#FFD85A",fontWeight:"900",letterSpacing:1},
  welcome:{paddingVertical:16},
  welcomeSmall:{color:"#8190A8",fontSize:10,letterSpacing:2,fontWeight:"800"},
  welcomeName:{color:"#F5F7FB",fontSize:25,fontWeight:"900",marginTop:4},
  welcomeCar:{color:"#8290A6",fontSize:12,marginTop:4},
  speedPanel:{marginTop:12,marginBottom:12,padding:15,backgroundColor:"#102A25",borderWidth:1,borderColor:"#24634F",borderRadius:14,flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
  speedLabel:{color:"#83BDA9",fontSize:11,fontWeight:"900",letterSpacing:1.5},
  speedHint:{color:"#5E8E7D",fontSize:9,marginTop:4,letterSpacing:1},
  speedValue:{color:"#35E0A5",fontSize:30,fontWeight:"900"},
  speedUnit:{color:"#91CDB7",fontSize:12,fontWeight:"800"},
  heroCard:{backgroundColor:"#111B2B",borderWidth:1,borderColor:"#66521D",padding:20,borderRadius:20,marginBottom:15},
  heroLabel:{color:"#FFD34E",fontSize:10,fontWeight:"900",letterSpacing:2},
  heroAmount:{color:"#FFD34E",fontSize:34,fontWeight:"900",marginTop:8},
  currency:{fontSize:13,color:"#FFE18A"},
  heroFoot:{color:"#A8B5C9",fontSize:11,marginTop:4,marginBottom:17},
  action:{backgroundColor:"#FFC928",paddingVertical:14,paddingHorizontal:15,borderRadius:12,alignItems:"center",marginTop:12},
  actionText:{color:"#17130A",fontSize:11,fontWeight:"900",letterSpacing:1},
  secondary:{backgroundColor:"#1A2B40",borderWidth:1,borderColor:"#2A405B"},
  secondaryText:{color:"#D8E3F3"},
  danger:{backgroundColor:"#5A2630"},
  quickGrid:{flexDirection:"row",flexWrap:"wrap",gap:10,marginBottom:5},
  quickCard:{width:"48%",backgroundColor:"#111C2D",borderWidth:1,borderColor:"#1E2D43",borderRadius:16,padding:15,minHeight:112},
  quickIcon:{color:"#2BD5AD",fontSize:22,fontWeight:"800"},
  quickTitle:{color:"#F1F4F9",fontSize:13,fontWeight:"800",marginTop:8},
  quickHint:{color:"#8290A6",fontSize:10,marginTop:4},
  card:{backgroundColor:"#101827",borderWidth:1,borderColor:"#26354B",padding:16,borderRadius:17,marginTop:14},
  sectionTitle:{color:"#8D9AB0",fontSize:10,fontWeight:"900",letterSpacing:1.6,marginBottom:14},
  muted:{color:"#8190A6",fontSize:11,lineHeight:17},
  itemMain:{color:"#F1F4F9",fontSize:13,fontWeight:"800"},
  amountSmall:{color:"#32D8B0",fontSize:13,fontWeight:"900",marginTop:5},
  fieldWrap:{marginBottom:13},
  fieldLabel:{color:"#8C9AB0",fontSize:9,fontWeight:"900",letterSpacing:1.2,marginBottom:7},
  input:{backgroundColor:"#0A1321",borderWidth:1,borderColor:"#26364D",borderRadius:10,color:"#F4F7FB",paddingHorizontal:12,paddingVertical:12,fontSize:13},
  gpsLine:{flexDirection:"row",alignItems:"center",marginBottom:10,backgroundColor:"#142235",padding:11,borderRadius:10},
  gpsText:{color:"#D5DFED",fontSize:12,fontWeight:"700"},
  coords:{color:"#91A4BF",fontSize:10,marginTop:9,backgroundColor:"#101C2D",padding:9,borderRadius:8},
  map:{height:320,borderRadius:16},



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
  navActive:{color:"#FFC928"},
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
