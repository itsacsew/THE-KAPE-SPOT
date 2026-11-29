// app/(tabs)/others.tsx
import { useState, useEffect } from 'react';
import {
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    ImageBackground,
    Alert,
    Modal,
    TextInput,
    KeyboardAvoidingView,
    Platform,
    ActivityIndicator,
    PermissionsAndroid,
    View
} from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Feather } from "@expo/vector-icons";
import Navbar from '@/components/Navbar';
import { NetworkScanner } from '@/lib/network-scanner';
import { useFocusEffect } from '@react-navigation/native';
import React from 'react';
import { OfflineSyncService } from '@/lib/offline-sync';
import {
    getFirestore,
    collection,
    getDocs,
    query,
    orderBy,
    addDoc,
    serverTimestamp,
    deleteDoc,
    doc
} from 'firebase/firestore';
import { app } from '@/lib/firebase-config';
import * as Sharing from 'expo-sharing';
import BleManager from 'react-native-ble-manager';

interface ExpenseEntry {
    description: string;
    cost: number;
}

interface ExpenseDocument {
    id?: string;
    expenses: ExpenseEntry[];
    total: number;
    timestamp: any;
    createdAt?: string;
}

interface BluetoothConnection {
    connected: boolean;
    deviceName: string;
    peripheralId: string;
    serviceId: string;
    connectedAt: string | null;
}

interface MenuItem {
    id: string;
    code: string;
    name: string;
    price: number;
    category: string;
    stocks: number;
    sales: number;
    status: boolean;
    isOffline?: boolean;
    firebaseId?: string;
}

interface CupItem {
    id: string;
    name: string;
    stocks: number;
    size?: string;
    status?: boolean;
    isOffline?: boolean;
    firebaseId?: string;
}

interface PackageItem {
    id: string;
    name: string;
    category: string;
    stocks: number;
    items?: any[];
    isOffline?: boolean;
    firebaseId?: string;
}

export default function OthersScreen() {
    const [isOnlineMode, setIsOnlineMode] = useState<boolean>(false);
    const [isBluetoothConnected, setIsBluetoothConnected] = useState<boolean>(false);
    const [bluetoothDeviceName, setBluetoothDeviceName] = useState<string>('');
    const [bluetoothConnection, setBluetoothConnection] = useState<BluetoothConnection | null>(null);
    
    // Expenses Modal
    const [expensesModalVisible, setExpensesModalVisible] = useState(false);
    const [allExpenses, setAllExpenses] = useState<ExpenseDocument[]>([]);
    const [loadingExpenses, setLoadingExpenses] = useState(false);
    const [exportingExpenses, setExportingExpenses] = useState(false);

    // Expense Entry Modal
    const [modalVisible, setModalVisible] = useState(false);
    const [savingExpense, setSavingExpense] = useState(false);
    const [expenseRows, setExpenseRows] = useState([{ description: '', cost: '' }]);

    // Printing states
    const [isPrinting, setIsPrinting] = useState(false);

    // ✅ NEW: Preview Modal states (for Food Items preview)
    const [previewModalVisible, setPreviewModalVisible] = useState(false);
    const [previewContent, setPreviewContent] = useState<string>('');
    const [generatingPreview, setGeneratingPreview] = useState(false);

    const db = getFirestore(app);

    // Check Bluetooth connection status
    useEffect(() => {
        const checkBluetoothConnection = async () => {
            try {
                const syncService = OfflineSyncService.getInstance();
                const bluetoothInfo = await syncService.getItem('bluetoothConnection');

                if (bluetoothInfo) {
                    const connectionData: BluetoothConnection = JSON.parse(bluetoothInfo);
                    setIsBluetoothConnected(connectionData.connected || false);
                    setBluetoothDeviceName(connectionData.deviceName || 'Bluetooth Device');
                    setBluetoothConnection(connectionData);
                } else {
                    setIsBluetoothConnected(false);
                    setBluetoothDeviceName('');
                    setBluetoothConnection(null);
                }
            } catch (error) {
                setIsBluetoothConnected(false);
                setBluetoothDeviceName('');
                setBluetoothConnection(null);
            }
        };

        checkBluetoothConnection();
        const intervalId = setInterval(checkBluetoothConnection, 3000);

        return () => clearInterval(intervalId);
    }, []);

    const getConnectionMode = async (): Promise<'online' | 'offline'> => {
        try {
            const mode = await NetworkScanner.getApiBaseUrl();
            const isOnline = mode === 'online';
            setIsOnlineMode(isOnline);
            return mode;
        } catch (error) {
            setIsOnlineMode(false);
            return 'offline';
        }
    };

    useFocusEffect(
        React.useCallback(() => {
            loadAllExpenses();
            getConnectionMode();
        }, [])
    );

    // ==========================================
    // EXPENSES FUNCTIONS
    // ==========================================
    const loadAllExpenses = async () => {
        setLoadingExpenses(true);
        try {
            const connectionMode = await getConnectionMode();

            if (connectionMode === 'offline') {
                setAllExpenses([]);
            } else {
                const expensesCollection = collection(db, 'expenses');
                const expensesQuery = query(
                    expensesCollection,
                    orderBy('timestamp', 'desc')
                );

                const expensesSnapshot = await getDocs(expensesQuery);

                const expensesData: ExpenseDocument[] = expensesSnapshot.docs.map(doc => {
                    const data = doc.data();
                    return {
                        id: doc.id,
                        expenses: data.expenses || [],
                        total: data.total || 0,
                        timestamp: data.timestamp,
                        createdAt: data.timestamp?.toDate?.()?.toISOString() || new Date().toISOString()
                    };
                });

                setAllExpenses(expensesData);
            }
        } catch (error) {
            console.error('❌ Error loading expenses:', error);
            setAllExpenses([]);
        } finally {
            setLoadingExpenses(false);
        }
    };

    const openExpensesModal = async () => {
        await loadAllExpenses();
        setExpensesModalVisible(true);
    };

    const closeExpensesModal = () => {
        setExpensesModalVisible(false);
    };

    const getAllExpensesTotal = () => {
        return allExpenses.reduce((total, doc) => total + doc.total, 0);
    };

    // ==========================================
    // ADD EXPENSE FUNCTIONS
    // ==========================================
    const openExpenseModal = () => {
        setExpenseRows([{ description: '', cost: '' }]);
        setModalVisible(true);
    };

    const closeExpenseModal = () => {
        setExpenseRows([{ description: '', cost: '' }]);
        setModalVisible(false);
    };

    const addNewRow = () => {
        setExpenseRows([...expenseRows, { description: '', cost: '' }]);
    };

    const removeRow = (index: number) => {
        if (expenseRows.length > 1) {
            const newRows = expenseRows.filter((_, i) => i !== index);
            setExpenseRows(newRows);
        }
    };

    const updateRow = (index: number, field: 'description' | 'cost', value: string) => {
        const newRows = [...expenseRows];
        newRows[index][field] = value;
        setExpenseRows(newRows);
    };

    const getTotalExpenses = () => {
        return expenseRows.reduce((total, row) => {
            const cost = parseFloat(row.cost);
            return total + (isNaN(cost) ? 0 : cost);
        }, 0);
    };

    const saveExpensesToFirebase = async () => {
        const validRows = expenseRows.filter(row =>
            row.description.trim() && row.cost.trim() && !isNaN(parseFloat(row.cost)) && parseFloat(row.cost) > 0
        );

        if (validRows.length === 0) {
            Alert.alert('Error', 'Please enter at least one valid expense with description and cost');
            return;
        }

        if (!isOnlineMode) {
            Alert.alert('Offline Mode', 'Cannot save expenses while offline. Please connect to internet.');
            return;
        }

        setSavingExpense(true);
        try {
            const expenseEntries: ExpenseEntry[] = validRows.map(row => ({
                description: row.description.trim(),
                cost: parseFloat(row.cost)
            }));

            const total = expenseEntries.reduce((sum, entry) => sum + entry.cost, 0);

            const expenseDocument: ExpenseDocument = {
                expenses: expenseEntries,
                total: total,
                timestamp: serverTimestamp()
            };

            const expensesCollection = collection(db, 'expenses');
            await addDoc(expensesCollection, expenseDocument);

            Alert.alert('Success', `Expense document saved successfully!\nTotal: ₱${total.toFixed(2)}`);
            setExpenseRows([{ description: '', cost: '' }]);
            setModalVisible(false);
            loadAllExpenses();

        } catch (error) {
            console.error('❌ Error saving expenses:', error);
            Alert.alert('Error', 'Failed to save expenses. Please try again.');
        } finally {
            setSavingExpense(false);
        }
    };

    // ==========================================
    // ✅ NEW: HELPER — Today's consumed map
    // Same logic as items.tsx: only DONE/paid orders from TODAY
    // ==========================================
    const getTodayConsumedMap = async (): Promise<Record<string, number>> => {
        const consumedMap: Record<string, number> = {};

        const now = new Date();
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

        const isToday = (timestamp?: string) => {
            if (!timestamp) return false;
            try {
                const d = new Date(timestamp);
                if (isNaN(d.getTime())) return false;
                return d.getTime() >= startOfToday.getTime();
            } catch {
                return false;
            }
        };

        let allOrders: any[] = [];

        try {
            const syncService = OfflineSyncService.getInstance();
            const connectionMode = await getConnectionMode();

            if (connectionMode === 'online') {
                const ordersCollection = collection(db, 'orders');
                const snapshot = await getDocs(ordersCollection);
                allOrders = snapshot.docs.map(d => ({ ...d.data(), firebaseId: d.id }));
            } else {
                const localOrders = await syncService.getPendingReceipts();
                allOrders = localOrders || [];
            }
        } catch (err) {
            console.log('⚠️ [PRINT] Failed to fetch orders for today-consumed calc:', err);
            try {
                const syncService = OfflineSyncService.getInstance();
                const localOrders = await syncService.getPendingReceipts();
                allOrders = localOrders || [];
            } catch {
                allOrders = [];
            }
        }

        const paidOrders = allOrders.filter(o => {
            const status = (o.status || '').toLowerCase();
            return status === 'paid' || status === 'done';
        });

        for (const order of paidOrders) {
            const orderTime = order.updated_at || order.timestamp || order.created_at || '';
            if (!isToday(orderTime)) continue;

            const items = Array.isArray(order.items) ? order.items : [];
            for (const it of items) {
                if (!it || it.cancelled) continue;
                const name = (it.name || '').trim();
                const qty = Number(it.quantity) || 0;
                if (!name || qty <= 0) continue;

                const key = name.toLowerCase();
                if (!consumedMap[key]) consumedMap[key] = 0;
                consumedMap[key] += qty;
            }
        }

        return consumedMap;
    };

    // ==========================================
    // ✅ NEW: Build Food Items receipt (today's consumed)
    // ==========================================
    const buildFoodItemsReceipt = async (): Promise<string> => {
        const syncService = OfflineSyncService.getInstance();
        let items: MenuItem[] = [];

        const connectionMode = await getConnectionMode();

        if (connectionMode === 'online') {
            const itemsCollection = collection(db, 'items');
            const itemsSnapshot = await getDocs(itemsCollection);
            items = itemsSnapshot.docs.map(doc => ({
                id: doc.id,
                code: doc.data().code || '',
                name: doc.data().name || '',
                price: doc.data().price || 0,
                category: doc.data().category || 'Uncategorized',
                stocks: doc.data().stocks || 0,
                sales: doc.data().sales || 0,
                status: doc.data().status !== false
            }));
        } else {
            const localItems = await syncService.getItems();
            items = localItems as MenuItem[];
        }

        if (items.length === 0) {
            return '';
        }

        const consumedMap = await getTodayConsumedMap();

        const currentDate = new Date().toLocaleDateString();
        const currentTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

        let receiptContent = `\n\n      KAPESPOT INVENTORY\n`;
        receiptContent += `==============================\n`;
        receiptContent += `Date: ${currentDate} ${currentTime}\n`;
        receiptContent += `(Present Day Only)\n`;
        receiptContent += `==============================\n\n`;

        receiptContent += `ITEM NAME         STOCKS  CONSUME\n`;
        receiptContent += `------------------------------\n`;

        let printedCount = 0;

        items.forEach((item) => {
            const key = (item.name || '').trim().toLowerCase();
            const todayConsume = consumedMap[key] || 0;

            // ✅ Skip items with no consumption today
            if (todayConsume <= 0) return;

            printedCount++;

            let itemName = item.name.substring(0, 16);
            if (item.name.length > 16) {
                itemName = item.name.substring(0, 13) + '...';
            }

            const stocks = item.stocks.toString().padStart(6, ' ');
            const consume = todayConsume.toString().padStart(7, ' ');

            const line = `${itemName.padEnd(18, ' ')}${stocks} ${consume}\n`;
            receiptContent += line;
        });

        if (printedCount === 0) {
            receiptContent += `   (No consumption today)\n`;
        }

        receiptContent += `------------------------------\n`;
        receiptContent += `Items Consumed Today: ${printedCount}\n`;
        receiptContent += `==============================\n\n`;
        receiptContent += `   END OF INVENTORY REPORT\n\n\n`;

        return receiptContent;
    };

    // ==========================================
    // PRINTING FUNCTIONS
    // ==========================================
    
    // PRINT ALL EXPENSES
    const printAllExpenses = async () => {
        if (!isBluetoothConnected || !bluetoothConnection) {
            Alert.alert('Bluetooth Not Connected', 'Please connect to a Bluetooth printer first in Settings.');
            return;
        }

        if (allExpenses.length === 0) {
            Alert.alert('No Data', 'There are no expenses to print.');
            return;
        }

        setIsPrinting(true);
        try {
            const currentDate = new Date().toLocaleDateString();
            const currentTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

            let receiptContent = `\n\n    ALL EXPENSES REPORT\n`;
            receiptContent += `==============================\n`;
            receiptContent += `Date: ${currentDate}\n`;
            receiptContent += `Time: ${currentTime}\n`;
            receiptContent += `==============================\n\n`;

            allExpenses.forEach((expenseDoc, docIndex) => {
                const batchDate = expenseDoc.createdAt ?
                    new Date(expenseDoc.createdAt).toLocaleDateString() : 'Unknown Date';
                const batchTime = expenseDoc.createdAt ?
                    new Date(expenseDoc.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Unknown Time';

                receiptContent += `BATCH ${docIndex + 1}\n`;
                receiptContent += `Date: ${batchDate} ${batchTime}\n`;
                receiptContent += `------------------------------\n`;
                receiptContent += `Item                Cost\n`;
                receiptContent += `------------------------------\n`;

                expenseDoc.expenses.forEach((expense, expenseIndex) => {
                    const itemNumber = `${expenseIndex + 1}.`;
                    const description = expense.description.substring(0, 18);
                    const cost = `₱${expense.cost.toFixed(2)}`;

                    let line = `${itemNumber} ${description}`;
                    const targetLength = 22;
                    const currentLength = line.length;
                    if (currentLength < targetLength) {
                        line += ' '.repeat(targetLength - currentLength);
                    }
                    line += `${cost}\n`;

                    receiptContent += line;
                });

                receiptContent += `------------------------------\n`;
                receiptContent += `Batch Total: ₱${expenseDoc.total.toFixed(2)}\n\n`;
            });

            const grandTotal = getAllExpensesTotal();
            const totalBatches = allExpenses.length;
            const totalItems = allExpenses.reduce((total, doc) => total + doc.expenses.length, 0);

            receiptContent += `==============================\n`;
            receiptContent += `GRAND TOTAL\n`;
            receiptContent += `Amount: ₱${grandTotal.toFixed(2)}\n`;
            receiptContent += `Batches: ${totalBatches}\n`;
            receiptContent += `Items: ${totalItems}\n`;
            receiptContent += `==============================\n\n`;
            receiptContent += `   END OF EXPENSES REPORT\n\n\n`;

            await sendToBluetoothPrinter(receiptContent);
        } catch (error) {
            console.error('❌ Error printing all expenses:', error);
            Alert.alert('Print Error', 'Failed to print all expenses. Please check printer connection.');
        } finally {
            setIsPrinting(false);
        }
    };

    // ✅ UPDATED: PRINT FOOD ITEMS (today's consumed only)
    const printFoodItems = async () => {
        if (!isBluetoothConnected || !bluetoothConnection) {
            Alert.alert('Bluetooth Not Connected', 'Please connect to a Bluetooth printer first in Settings.');
            return;
        }

        setIsPrinting(true);
        try {
            const receiptContent = await buildFoodItemsReceipt();

            if (!receiptContent) {
                Alert.alert('No Data', 'There are no food items to print.');
                return;
            }

            await sendToBluetoothPrinter(receiptContent);
        } catch (error) {
            console.error('❌ Error printing food items:', error);
            Alert.alert('Print Error', 'Failed to print food items.');
        } finally {
            setIsPrinting(false);
        }
    };

    // ✅ NEW: OPEN FOOD ITEMS PREVIEW
    const openFoodItemsPreview = async () => {
        setGeneratingPreview(true);
        try {
            const receiptContent = await buildFoodItemsReceipt();

            if (!receiptContent) {
                Alert.alert('No Data', 'There are no food items to preview.');
                return;
            }

            setPreviewContent(receiptContent);
            setPreviewModalVisible(true);
        } catch (error) {
            console.error('❌ Preview error:', error);
            Alert.alert('Preview Error', 'Failed to generate preview.');
        } finally {
            setGeneratingPreview(false);
        }
    };

    const closePreviewModal = () => {
        setPreviewModalVisible(false);
        setPreviewContent('');
    };

    // ✅ NEW: PRINT FROM PREVIEW
    const printFromPreview = async () => {
        if (!isBluetoothConnected || !bluetoothConnection) {
            Alert.alert('Bluetooth Not Connected', 'Please connect to a Bluetooth printer first in Settings.');
            return;
        }

        setIsPrinting(true);
        try {
            await sendToBluetoothPrinter(previewContent);
            closePreviewModal();
        } catch (error) {
            console.error('Print Error:', error);
            Alert.alert('Print Error', 'Failed to print. Please check printer connection.');
        } finally {
            setIsPrinting(false);
        }
    };

    // PRINT CUPS
    const printCups = async () => {
        if (!isBluetoothConnected || !bluetoothConnection) {
            Alert.alert('Bluetooth Not Connected', 'Please connect to a Bluetooth printer first in Settings.');
            return;
        }

        setIsPrinting(true);
        try {
            const syncService = OfflineSyncService.getInstance();
            let cups: CupItem[] = [];

            const connectionMode = await getConnectionMode();

            if (connectionMode === 'online') {
                const cupsCollection = collection(db, 'cups');
                const cupsSnapshot = await getDocs(cupsCollection);
                cups = cupsSnapshot.docs.map(doc => ({
                    id: doc.id,
                    name: doc.data().name || '',
                    size: doc.data().size || '',
                    stocks: doc.data().stocks || 0,
                    status: doc.data().status !== false
                }));
            } else {
                cups = await syncService.getCups();
            }

            if (cups.length === 0) {
                Alert.alert('No Data', 'There are no cups to print.');
                return;
            }

            const currentDate = new Date().toLocaleDateString();
            const currentTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

            let receiptContent = `\n\n       KAPESPOT CUPS\n`;
            receiptContent += `==============================\n`;
            receiptContent += `Date: ${currentDate} ${currentTime}\n`;
            receiptContent += `==============================\n\n`;

            receiptContent += `CUP NAME          SIZE    STOCKS\n`;
            receiptContent += `------------------------------\n`;

            cups.forEach((cup) => {
                let cupName = cup.name.substring(0, 16);
                if (cup.name.length > 16) {
                    cupName = cup.name.substring(0, 13) + '...';
                }

                const size = (cup.size || 'N/A').padEnd(7, ' ');
                const stocks = cup.stocks.toString().padStart(6, ' ');

                let line = `${cupName.padEnd(18, ' ')}${size} ${stocks}\n`;
                receiptContent += line;
            });

            receiptContent += `------------------------------\n`;
            receiptContent += `Total Cups: ${cups.length}\n`;
            receiptContent += `==============================\n\n`;
            receiptContent += `   END OF CUPS REPORT\n\n\n`;

            await sendToBluetoothPrinter(receiptContent);
        } catch (error) {
            console.error('❌ Error printing cups:', error);
            Alert.alert('Print Error', 'Failed to print cups.');
        } finally {
            setIsPrinting(false);
        }
    };

    // PRINT STOCKS (FROM PACKAGE-INVENTORY)
    const printStocks = async () => {
        if (!isBluetoothConnected || !bluetoothConnection) {
            Alert.alert('Bluetooth Not Connected', 'Please connect to a Bluetooth printer first in Settings.');
            return;
        }

        setIsPrinting(true);
        try {
            const syncService = OfflineSyncService.getInstance();
            let packages: PackageItem[] = [];

            const connectionMode = await getConnectionMode();

            if (connectionMode === 'online') {
                const packagesCollection = collection(db, 'packages');
                const packagesSnapshot = await getDocs(packagesCollection);
                packages = packagesSnapshot.docs.map(doc => ({
                    id: doc.id,
                    name: doc.data().name || '',
                    category: doc.data().category || 'Uncategorized',
                    stocks: doc.data().stocks || 0,
                    items: doc.data().items || []
                }));
            } else {
                const localPackages = await syncService.getItem('packages');
                if (localPackages) {
                    packages = JSON.parse(localPackages);
                }
            }

            if (packages.length === 0) {
                Alert.alert('No Data', 'There are no stocks/packages to print.');
                return;
            }

            const currentDate = new Date().toLocaleDateString();
            const currentTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

            let receiptContent = `\n\n       KAPESPOT\n`;
            receiptContent += `       STOCKS\n`;
            receiptContent += `==============================\n`;
            receiptContent += `Date: ${currentDate} ${currentTime}\n`;
            receiptContent += `==============================\n\n`;

            packages.forEach((pkg, index) => {
                receiptContent += `NAME : ${pkg.name}\n`;
                receiptContent += `CATEGORY : ${pkg.category}\n`;
                receiptContent += `ITEM NAME : ${pkg.items?.map(i => i.name).join(', ') || 'N/A'}\n`;
                receiptContent += `STOCKS : ${pkg.stocks}\n`;
                receiptContent += `------------------------------\n`;
            });

            receiptContent += `==============================\n`;
            receiptContent += `Total Packages: ${packages.length}\n`;
            receiptContent += `==============================\n\n`;
            receiptContent += `   END OF STOCKS REPORT\n\n\n`;

            await sendToBluetoothPrinter(receiptContent);
        } catch (error) {
            console.error('❌ Error printing stocks:', error);
            Alert.alert('Print Error', 'Failed to print stocks.');
        } finally {
            setIsPrinting(false);
        }
    };

    // SHARED PRINT FUNCTION
    const sendToBluetoothPrinter = async (data: string) => {
        try {
            if (!isBluetoothConnected || !bluetoothConnection) {
                throw new Error('Bluetooth is not connected. Please connect to printer first.');
            }

            const syncService = OfflineSyncService.getInstance();
            const bluetoothService = await syncService.getItem('bluetoothService');

            if (!bluetoothService) {
                throw new Error('Bluetooth service not found');
            }

            const serviceData = JSON.parse(bluetoothService);
            const { peripheralId, serviceId, transfer } = serviceData;

            try {
                await BleManager.checkState();
            } catch {
                await BleManager.start({ showAlert: false });
            }

            const initializePrinter = [0x1B, 0x40];
            const leftAlign = [0x1B, 0x61, 0x00];
            const lineFeed = [0x0A];
            const paperCut = [0x1D, 0x56, 0x41, 0x10];

            const textBytes = Array.from(new TextEncoder().encode(data));

            const CHUNK_SIZE = 100;
            const chunks: number[][] = [];

            const firstChunk = [
                ...initializePrinter,
                ...leftAlign,
                ...textBytes.slice(0, CHUNK_SIZE)
            ];
            chunks.push(firstChunk);

            for (let i = CHUNK_SIZE; i < textBytes.length; i += CHUNK_SIZE) {
                chunks.push(textBytes.slice(i, i + CHUNK_SIZE));
            }

            const lastChunk = chunks[chunks.length - 1];
            lastChunk.push(...lineFeed, ...lineFeed, ...paperCut);

            for (let i = 0; i < chunks.length; i++) {
                const chunk = chunks[i];
                await BleManager.write(
                    peripheralId,
                    serviceId,
                    transfer,
                    chunk,
                    chunk.length
                );

                if (i < chunks.length - 1) {
                    await new Promise(resolve => setTimeout(resolve, 100));
                }
            }

            Alert.alert('Print Success', 'Report printed successfully!');

        } catch (error) {
            let errorMessage = 'Print failed. ';
            if (error instanceof Error) {
                errorMessage += error.message;
            } else {
                errorMessage += 'Unknown error occurred.';
            }
            throw new Error(errorMessage);
        }
    };

    return (
        <ThemedView style={styles.container}>
            <Navbar activeNav="others" />

            <ImageBackground
                source={require('@/assets/images/kape1.png')}
                style={styles.backgroundImage}
                resizeMode="cover"
            >
                <ScrollView style={styles.scrollContainer} showsVerticalScrollIndicator={false}>
                    <ThemedView style={styles.content}>
                        <ThemedView style={styles.headerContainer}>
                            <ThemedView style={styles.headerSection}>
                                <ThemedView style={styles.headerTop}>
                                    <ThemedText style={styles.mainTitle}>Others</ThemedText>
                                    <ThemedView style={styles.headerButtons}>
                                        <TouchableOpacity
                                            style={styles.reloadButton}
                                            onPress={loadAllExpenses}
                                        >
                                            <Feather name="refresh-cw" size={18} color="#874E3B" />
                                        </TouchableOpacity>
                                    </ThemedView>
                                </ThemedView>

                                {isBluetoothConnected ? (
                                    <ThemedView style={styles.bluetoothStatus}>
                                        <Feather name="bluetooth" size={14} color="#007AFF" />
                                        <ThemedText style={styles.bluetoothStatusText}>
                                            Connected to {bluetoothDeviceName}
                                        </ThemedText>
                                    </ThemedView>
                                ) : (
                                    <ThemedView style={styles.bluetoothStatusOffline}>
                                        <Feather name="bluetooth" size={14} color="#DC2626" />
                                        <ThemedText style={styles.bluetoothStatusTextOffline}>
                                            Bluetooth printer not connected
                                        </ThemedText>
                                    </ThemedView>
                                )}
                            </ThemedView>
                        </ThemedView>

                        {/* SALES & EXPENSES SECTION */}
                        <ThemedView style={styles.sectionCard}>
                            <ThemedView style={styles.sectionHeader}>
                                <ThemedView style={styles.sectionIconContainer}>
                                    <Feather name="dollar-sign" size={20} color="#16A34A" />
                                </ThemedView>
                                <ThemedText style={styles.sectionTitle}>Sales & Expenses</ThemedText>
                            </ThemedView>

                            <ThemedView style={styles.buttonRow}>
                                {/* All Expenses Button */}
                                <TouchableOpacity
                                    style={styles.actionButton}
                                    onPress={openExpensesModal}
                                >
                                    <Feather name="list" size={20} color="#FFFEEA" />
                                    <ThemedText style={styles.actionButtonText}>All Expenses</ThemedText>
                                </TouchableOpacity>

                                {/* Print Expenses Button */}
                                <TouchableOpacity
                                    style={[
                                        styles.actionButton,
                                        (!isBluetoothConnected || allExpenses.length === 0 || isPrinting) && styles.actionButtonDisabled
                                    ]}
                                    onPress={printAllExpenses}
                                    disabled={!isBluetoothConnected || allExpenses.length === 0 || isPrinting}
                                >
                                    {isPrinting ? (
                                        <ActivityIndicator size="small" color="#FFFEEA" />
                                    ) : (
                                        <Feather name="printer" size={20} color="#FFFEEA" />
                                    )}
                                    <ThemedText style={styles.actionButtonText}>Print Expenses</ThemedText>
                                </TouchableOpacity>
                            </ThemedView>

                            {/* Add Expense Button */}
                            <TouchableOpacity
                                style={[styles.actionButton, styles.addExpenseButton]}
                                onPress={openExpenseModal}
                            >
                                <Feather name="plus" size={20} color="#FFFEEA" />
                                <ThemedText style={styles.actionButtonText}>Add New Expense</ThemedText>
                            </TouchableOpacity>
                        </ThemedView>

                        {/* ✅ UPDATED: FOOD ITEMS SECTION with Preview + Print side by side */}
                        <ThemedView style={styles.sectionCard}>
                            <ThemedView style={styles.sectionHeader}>
                                <ThemedView style={styles.sectionIconContainer}>
                                    <Feather name="coffee" size={20} color="#874E3B" />
                                </ThemedView>
                                <ThemedText style={styles.sectionTitle}>Food Items</ThemedText>
                            </ThemedView>

                            <ThemedView style={styles.buttonRow}>
                                {/* ✅ NEW: Preview Button */}
                                <TouchableOpacity
                                    style={[
                                        styles.actionButton,
                                        styles.previewButton,
                                        generatingPreview && styles.actionButtonDisabled
                                    ]}
                                    onPress={openFoodItemsPreview}
                                    disabled={generatingPreview}
                                >
                                    {generatingPreview ? (
                                        <ActivityIndicator size="small" color="#874E3B" />
                                    ) : (
                                        <Feather name="eye" size={20} color="#874E3B" />
                                    )}
                                    <ThemedText style={styles.previewButtonText}>Preview</ThemedText>
                                </TouchableOpacity>

                                {/* Print Food Items Button (today's consumed only) */}
                                <TouchableOpacity
                                    style={[
                                        styles.actionButton,
                                        (!isBluetoothConnected || isPrinting) && styles.actionButtonDisabled
                                    ]}
                                    onPress={printFoodItems}
                                    disabled={!isBluetoothConnected || isPrinting}
                                >
                                    {isPrinting ? (
                                        <ActivityIndicator size="small" color="#FFFEEA" />
                                    ) : (
                                        <Feather name="printer" size={20} color="#FFFEEA" />
                                    )}
                                    <ThemedText style={styles.actionButtonText}>Print Food Items</ThemedText>
                                </TouchableOpacity>
                            </ThemedView>
                        </ThemedView>

                        {/* CUPS SECTION */}
                        <ThemedView style={styles.sectionCard}>
                            <ThemedView style={styles.sectionHeader}>
                                <ThemedView style={styles.sectionIconContainer}>
                                    <Feather name="package" size={20} color="#D97706" />
                                </ThemedView>
                                <ThemedText style={styles.sectionTitle}>Cups</ThemedText>
                            </ThemedView>

                            <ThemedView style={styles.buttonRow}>
                                <TouchableOpacity
                                    style={[
                                        styles.actionButton,
                                        (!isBluetoothConnected || isPrinting) && styles.actionButtonDisabled
                                    ]}
                                    onPress={printCups}
                                    disabled={!isBluetoothConnected || isPrinting}
                                >
                                    {isPrinting ? (
                                        <ActivityIndicator size="small" color="#FFFEEA" />
                                    ) : (
                                        <Feather name="printer" size={20} color="#FFFEEA" />
                                    )}
                                    <ThemedText style={styles.actionButtonText}>Print Cups</ThemedText>
                                </TouchableOpacity>
                            </ThemedView>
                        </ThemedView>

                        {/* STOCKS / PACKAGES SECTION */}
                        <ThemedView style={styles.sectionCard}>
                            <ThemedView style={styles.sectionHeader}>
                                <ThemedView style={styles.sectionIconContainer}>
                                    <Feather name="box" size={20} color="#0084FF" />
                                </ThemedView>
                                <ThemedText style={styles.sectionTitle}>Stocks (Packages)</ThemedText>
                            </ThemedView>

                            <ThemedView style={styles.buttonRow}>
                                <TouchableOpacity
                                    style={[
                                        styles.actionButton,
                                        (!isBluetoothConnected || isPrinting) && styles.actionButtonDisabled
                                    ]}
                                    onPress={printStocks}
                                    disabled={!isBluetoothConnected || isPrinting}
                                >
                                    {isPrinting ? (
                                        <ActivityIndicator size="small" color="#FFFEEA" />
                                    ) : (
                                        <Feather name="printer" size={20} color="#FFFEEA" />
                                    )}
                                    <ThemedText style={styles.actionButtonText}>Print Stocks</ThemedText>
                                </TouchableOpacity>
                            </ThemedView>
                        </ThemedView>
                    </ThemedView>
                </ScrollView>
            </ImageBackground>

            {/* ✅ NEW: FOOD ITEMS PREVIEW MODAL */}
            <Modal
                visible={previewModalVisible}
                animationType="slide"
                transparent={true}
                onRequestClose={closePreviewModal}
            >
                <ThemedView style={styles.previewModalOverlay}>
                    <ThemedView style={styles.previewModalContainer}>
                        <ThemedView style={styles.previewModalHeader}>
                            <ThemedView>
                                <ThemedText style={styles.previewModalTitle}>Print Preview</ThemedText>
                                <ThemedText style={styles.previewModalSubtitle}>
                                    Food Items — Present Day Consumption Only
                                </ThemedText>
                            </ThemedView>
                            <TouchableOpacity
                                style={styles.previewCloseButton}
                                onPress={closePreviewModal}
                            >
                                <Feather name="x" size={20} color="#874E3B" />
                            </TouchableOpacity>
                        </ThemedView>

                        <ScrollView
                            style={styles.previewScrollView}
                            showsVerticalScrollIndicator={true}
                        >
                            <ThemedText style={styles.previewText}>
                                {previewContent}
                            </ThemedText>
                        </ScrollView>

                        <ThemedView style={styles.previewModalActions}>
                            <TouchableOpacity
                                style={styles.previewCancelButton}
                                onPress={closePreviewModal}
                            >
                                <ThemedText style={styles.previewCancelButtonText}>
                                    Close
                                </ThemedText>
                            </TouchableOpacity>

                            <TouchableOpacity
                                style={[
                                    styles.previewPrintButton,
                                    (!isBluetoothConnected || isPrinting) && styles.previewPrintButtonDisabled
                                ]}
                                onPress={printFromPreview}
                                disabled={!isBluetoothConnected || isPrinting}
                            >
                                {isPrinting ? (
                                    <ActivityIndicator size="small" color="#FFFEEA" />
                                ) : (
                                    <>
                                        <Feather
                                            name="printer"
                                            size={16}
                                            color="#FFFEEA"
                                            style={{ marginRight: 6 }}
                                        />
                                        <ThemedText style={styles.previewPrintButtonText}>
                                            Print Now
                                        </ThemedText>
                                    </>
                                )}
                            </TouchableOpacity>
                        </ThemedView>
                    </ThemedView>
                </ThemedView>
            </Modal>

            {/* ALL EXPENSES MODAL */}
            <Modal
                animationType="slide"
                transparent={true}
                visible={expensesModalVisible}
                onRequestClose={closeExpensesModal}
            >
                <KeyboardAvoidingView
                    style={styles.modalOverlay}
                    behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                >
                    <ScrollView
                        contentContainerStyle={styles.modalScrollContainer}
                        showsVerticalScrollIndicator={false}
                    >
                        <ThemedView style={styles.modalContent}>
                            <ThemedView style={styles.modalHeader}>
                                <ThemedView style={styles.modalHeaderLeft}>
                                    <ThemedText style={styles.modalTitle}>All Expenses</ThemedText>
                                    <ThemedText style={styles.expensesCount}>
                                        {allExpenses.length} batch{allExpenses.length !== 1 ? 'es' : ''}
                                    </ThemedText>
                                </ThemedView>
                                <ThemedView style={styles.modalHeaderRight}>
                                    <TouchableOpacity
                                        style={[
                                            styles.printButton,
                                            (!isBluetoothConnected || allExpenses.length === 0) && styles.printButtonDisabled
                                        ]}
                                        onPress={printAllExpenses}
                                        disabled={!isBluetoothConnected || allExpenses.length === 0}
                                    >
                                        <Feather
                                            name="printer"
                                            size={18}
                                            color={(!isBluetoothConnected || allExpenses.length === 0) ? "#C4A484" : "#874E3B"}
                                        />
                                    </TouchableOpacity>
                                    <TouchableOpacity onPress={closeExpensesModal} style={styles.closeButton}>
                                        <Feather name="x" size={24} color="#874E3B" />
                                    </TouchableOpacity>
                                </ThemedView>
                            </ThemedView>

                            {loadingExpenses ? (
                                <ThemedView style={styles.loadingContainer}>
                                    <ThemedText>Loading expenses...</ThemedText>
                                </ThemedView>
                            ) : allExpenses.length === 0 ? (
                                <ThemedView style={styles.noDataContainer}>
                                    <Feather name="file-text" size={32} color="#854442" />
                                    <ThemedText style={styles.noDataText}>No expenses recorded</ThemedText>
                                </ThemedView>
                            ) : (
                                <>
                                    <ThemedView style={styles.exportSummary}>
                                        <ThemedText style={styles.exportSummaryText}>
                                            Total: ₱{getAllExpensesTotal().toFixed(2)} • {allExpenses.length} batches
                                        </ThemedText>
                                    </ThemedView>

                                    <ScrollView
                                        style={styles.expensesListContainer}
                                        showsVerticalScrollIndicator={false}
                                    >
                                        {allExpenses.map((expenseDoc, docIndex) => (
                                            <ThemedView key={expenseDoc.id || docIndex} style={styles.expenseDocument}>
                                                <ThemedView style={styles.expenseDocHeader}>
                                                    <ThemedText style={styles.expenseDocDate}>
                                                        {expenseDoc.createdAt ?
                                                            new Date(expenseDoc.createdAt).toLocaleDateString() + ' ' +
                                                            new Date(expenseDoc.createdAt).toLocaleTimeString([], {
                                                                hour: '2-digit', minute: '2-digit'
                                                            })
                                                            : 'Unknown Date'
                                                        }
                                                    </ThemedText>
                                                    <ThemedText style={styles.expenseDocTotal}>
                                                        ₱{expenseDoc.total.toFixed(2)}
                                                    </ThemedText>
                                                </ThemedView>

                                                {expenseDoc.expenses.map((expense, expenseIndex) => (
                                                    <ThemedView key={expenseIndex} style={styles.expenseItem}>
                                                        <ThemedView style={styles.expenseDescription}>
                                                            <ThemedText style={styles.expenseText}>
                                                                {expense.description}
                                                            </ThemedText>
                                                        </ThemedView>
                                                        <ThemedView style={styles.expenseCost}>
                                                            <ThemedText style={styles.expenseText}>
                                                                ₱{expense.cost.toFixed(2)}
                                                            </ThemedText>
                                                        </ThemedView>
                                                    </ThemedView>
                                                ))}
                                            </ThemedView>
                                        ))}
                                    </ScrollView>
                                </>
                            )}

                            <ThemedView style={styles.modalButtons}>
                                <TouchableOpacity
                                    style={[styles.modalButton, styles.closeExpenseButton]}
                                    onPress={closeExpensesModal}
                                >
                                    <ThemedText style={styles.closeExpenseButtonText}>Close</ThemedText>
                                </TouchableOpacity>
                            </ThemedView>
                        </ThemedView>
                    </ScrollView>
                </KeyboardAvoidingView>
            </Modal>

            {/* ADD EXPENSE MODAL */}
            <Modal
                animationType="slide"
                transparent={true}
                visible={modalVisible}
                onRequestClose={closeExpenseModal}
            >
                <KeyboardAvoidingView
                    style={styles.modalOverlay}
                    behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                >
                    <ScrollView
                        contentContainerStyle={styles.modalScrollContainer}
                        showsVerticalScrollIndicator={false}
                    >
                        <ThemedView style={styles.modalContent}>
                            <ThemedView style={styles.modalHeader}>
                                <ThemedText style={styles.modalTitle}>Add Expenses</ThemedText>
                                <TouchableOpacity onPress={closeExpenseModal} style={styles.closeButton}>
                                    <Feather name="x" size={24} color="#874E3B" />
                                </TouchableOpacity>
                            </ThemedView>

                            <ThemedView style={styles.tableHeader}>
                                <ThemedView style={[styles.tableCell, styles.headerCell, { flex: 2 }]}>
                                    <ThemedText style={styles.headerText}>Expenses</ThemedText>
                                </ThemedView>
                                <ThemedView style={[styles.tableCell, styles.headerCell, { flex: 1 }]}>
                                    <ThemedText style={styles.headerText}>Cost</ThemedText>
                                </ThemedView>
                                <ThemedView style={[styles.tableCell, styles.headerCell, { flex: 0.5 }]}>
                                    <TouchableOpacity style={styles.addButton} onPress={addNewRow}>
                                        <Feather name="plus" size={20} color="#16A34A" />
                                    </TouchableOpacity>
                                </ThemedView>
                            </ThemedView>

                            <View style={styles.tableContainer}>
                                {expenseRows.map((row, index) => (
                                    <ThemedView key={index} style={styles.tableRow}>
                                        <ThemedView style={[styles.tableCell, { flex: 2 }]}>
                                            <TextInput
                                                style={styles.textInput}
                                                placeholder="Enter expense..."
                                                placeholderTextColor="#8B7355"
                                                value={row.description}
                                                onChangeText={(value) => updateRow(index, 'description', value)}
                                                returnKeyType="next"
                                            />
                                        </ThemedView>
                                        <ThemedView style={[styles.tableCell, { flex: 1 }]}>
                                            <TextInput
                                                style={styles.textInput}
                                                placeholder="0.00"
                                                placeholderTextColor="#8B7355"
                                                value={row.cost}
                                                onChangeText={(value) => updateRow(index, 'cost', value)}
                                                keyboardType="decimal-pad"
                                                returnKeyType="done"
                                            />
                                        </ThemedView>
                                        <ThemedView style={[styles.tableCell, { flex: 0.5 }]}>
                                            {expenseRows.length > 1 && (
                                                <TouchableOpacity
                                                    style={styles.removeButton}
                                                    onPress={() => removeRow(index)}
                                                >
                                                    <Feather name="trash-2" size={16} color="#DC2626" />
                                                </TouchableOpacity>
                                            )}
                                        </ThemedView>
                                    </ThemedView>
                                ))}
                            </View>

                            <ThemedView style={styles.totalRow}>
                                <ThemedView style={[styles.tableCell, { flex: 2 }]}>
                                    <ThemedText style={styles.totalLabel}>Total</ThemedText>
                                </ThemedView>
                                <ThemedView style={[styles.tableCell, { flex: 1 }]}>
                                    <ThemedText style={styles.totalValue}>
                                        ₱{getTotalExpenses().toFixed(2)}
                                    </ThemedText>
                                </ThemedView>
                                <ThemedView style={[styles.tableCell, { flex: 0.5 }]} />
                            </ThemedView>

                            <ThemedView style={styles.modalButtons}>
                                <TouchableOpacity
                                    style={[styles.modalButton, styles.cancelButton]}
                                    onPress={closeExpenseModal}
                                >
                                    <ThemedText style={styles.cancelButtonText}>Cancel</ThemedText>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={[styles.modalButton, styles.saveButton, savingExpense && styles.saveButtonDisabled]}
                                    onPress={saveExpensesToFirebase}
                                    disabled={savingExpense}
                                >
                                    <ThemedText style={styles.saveButtonText}>
                                        {savingExpense ? 'Saving...' : 'Save Expenses'}
                                    </ThemedText>
                                </TouchableOpacity>
                            </ThemedView>
                        </ThemedView>
                    </ScrollView>
                </KeyboardAvoidingView>
            </Modal>
        </ThemedView>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#FFFEEA',
    },
    backgroundImage: {
        flex: 1,
    },
    scrollContainer: {
        flex: 1,
        backgroundColor: 'transparent'
    },
    content: {
        flex: 1,
        padding: 16,
        backgroundColor: 'transparent',
    },
    headerContainer: {
        marginBottom: 16,
        backgroundColor: 'transparent'
    },
    headerSection: {
        backgroundColor: 'rgba(223, 204, 175, 0.7)',
        borderRadius: 12,
        padding: 16,
        borderWidth: 1,
        borderColor: '#854442',
    },
    headerTop: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 8,
        backgroundColor: 'transparent'
    },
    headerButtons: {
        flexDirection: 'row',
        gap: 8,
        backgroundColor: 'transparent'
    },
    mainTitle: {
        fontSize: 28,
        color: '#854442',
        fontFamily: 'LobsterTwoItalic',
    },
    reloadButton: {
        width: 38,
        height: 38,
        borderRadius: 8,
        backgroundColor: '#F5E6D3',
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#854442',
    },
    bluetoothStatus: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#E3F2FD',
        padding: 8,
        borderRadius: 6,
        marginBottom: 12,
        borderWidth: 1,
        borderColor: '#007AFF',
    },
    bluetoothStatusOffline: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#FEF2F2',
        padding: 8,
        borderRadius: 6,
        marginBottom: 12,
        borderWidth: 1,
        borderColor: '#DC2626',
    },
    bluetoothStatusText: {
        fontSize: 12,
        color: '#007AFF',
        marginLeft: 8,
        fontWeight: '500',
    },
    bluetoothStatusTextOffline: {
        fontSize: 12,
        color: '#DC2626',
        marginLeft: 8,
        fontWeight: '500',
    },
    sectionCard: {
        backgroundColor: '#E8D8C8',
        borderRadius: 12,
        padding: 16,
        marginBottom: 12,
        borderWidth: 1,
        borderColor: '#854442',
    },
    sectionHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 12,
        backgroundColor: 'transparent'
    },
    sectionIconContainer: {
        width: 36,
        height: 36,
        borderRadius: 18,
        backgroundColor: '#F5E6D3',
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 12,
    },
    sectionTitle: {
        fontSize: 18,
        fontWeight: 'bold',
        color: '#874E3B',
        fontFamily: 'LobsterTwoRegular',
    },
    buttonRow: {
        flexDirection: 'row',
        gap: 8,
        marginBottom: 8,
        backgroundColor: 'transparent'
    },
    actionButton: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#854442',
        paddingVertical: 12,
        paddingHorizontal: 12,
        borderRadius: 8,
        gap: 8,
        borderWidth: 1,
        borderColor: '#6B3E2D',
    },
    actionButtonDisabled: {
        backgroundColor: '#C4A484',
        borderColor: '#6B3E2D',
    },
    actionButtonText: {
        color: '#FFFEEA',
        fontSize: 13,
        fontWeight: 'bold',
    },
    addExpenseButton: {
        backgroundColor: '#C4A484',
        borderColor: '#6B3E2D',
    },
    // ✅ NEW: Preview button styles (light/outline so it's visually distinct from Print)
    previewButton: {
        backgroundColor: '#F5E6D3',
        borderColor: '#854442',
    },
    previewButtonText: {
        color: '#874E3B',
        fontSize: 13,
        fontWeight: 'bold',
    },
    // MODAL STYLES (COPIED FROM sales-expense.tsx)
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.5)',
        justifyContent: 'flex-end',
    },
    modalScrollContainer: {
        flexGrow: 1,
        justifyContent: 'flex-end',
        paddingHorizontal: 20,
        paddingBottom: 20,
    },
    modalContent: {
        backgroundColor: '#FFFEEA',
        borderRadius: 16,
        padding: 20,
        borderWidth: 2,
        borderColor: '#854442',
        maxHeight: '80%',
    },
    modalHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 16,
        backgroundColor: 'transparent'
    },
    modalHeaderLeft: {
        flex: 1,
        backgroundColor: 'transparent'
    },
    modalHeaderRight: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: 'transparent'
    },
    modalTitle: {
        fontSize: 20,
        fontWeight: 'bold',
        color: '#874E3B',
    },
    expensesCount: {
        fontSize: 12,
        color: '#8B7355',
        marginTop: 2,
    },
    closeButton: {
        padding: 4,
    },
    loadingContainer: {
        padding: 20,
        alignItems: 'center',
    },
    noDataContainer: {
        height: 180,
        justifyContent: 'center',
        alignItems: 'center',
    },
    noDataText: {
        fontSize: 12,
        color: '#8B7355',
        marginTop: 8,
        textAlign: 'center',
    },
    printButton: {
        width: 40,
        height: 40,
        borderRadius: 8,
        backgroundColor: '#F5E6D3',
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#854442',
    },
    printButtonDisabled: {
        backgroundColor: '#F5E6D3',
        borderColor: '#C4A484',
    },
    exportSummary: {
        backgroundColor: '#F5E6D3',
        padding: 12,
        borderRadius: 8,
        marginBottom: 12,
        borderWidth: 1,
        borderColor: '#854442',
    },
    exportSummaryText: {
        fontSize: 14,
        fontWeight: 'bold',
        color: '#874E3B',
        textAlign: 'center',
    },
    expensesListContainer: {
        maxHeight: 400,
        marginBottom: 16,
    },
    expenseDocument: {
        backgroundColor: '#F5E6D3',
        borderRadius: 8,
        padding: 12,
        marginBottom: 12,
        borderWidth: 1,
        borderColor: '#854442',
    },
    expenseDocHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 8,
        paddingBottom: 8,
        borderBottomWidth: 1,
        borderBottomColor: '#854442',
        backgroundColor: 'transparent'
    },
    expenseDocDate: {
        fontSize: 12,
        fontWeight: '600',
        color: '#5A3921',
    },
    expenseDocTotal: {
        fontSize: 14,
        fontWeight: 'bold',
        color: '#874E3B',
    },
    expenseItem: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: 4,
        backgroundColor: 'transparent'
    },
    expenseDescription: {
        flex: 2,
        backgroundColor: 'transparent'
    },
    expenseCost: {
        flex: 1,
        alignItems: 'flex-end',
        backgroundColor: 'transparent'
    },
    expenseText: {
        fontSize: 12,
        color: '#5A3921',
    },
    modalButtons: {
        flexDirection: 'row',
        gap: 12,
        marginTop: 20,
        backgroundColor: 'transparent'
    },
    modalButton: {
        flex: 1,
        paddingVertical: 12,
        borderRadius: 8,
        alignItems: 'center',
        justifyContent: 'center',
    },
    closeExpenseButton: {
        backgroundColor: '#874E3B',
        borderWidth: 1,
        borderColor: '#874E3B',
    },
    closeExpenseButtonText: {
        color: '#FFFEEA',
        fontWeight: 'bold',
        fontSize: 16,
    },
    // ADD EXPENSE TABLE STYLES
    tableHeader: {
        flexDirection: 'row',
        borderBottomWidth: 2,
        borderBottomColor: '#874E3B',
        marginBottom: 8,
        paddingBottom: 8,
        backgroundColor: 'transparent'
    },
    tableContainer: {
        maxHeight: 200,
    },
    tableRow: {
        flexDirection: 'row',
        paddingVertical: 8,
        alignItems: 'center',
        backgroundColor: 'transparent'
    },
    totalRow: {
        flexDirection: 'row',
        borderTopWidth: 2,
        borderTopColor: '#854442',
        paddingVertical: 12,
        marginTop: 8,
        borderBottomWidth: 2,
        backgroundColor: 'transparent',
        borderBottomColor: '#854442',
        borderLeftColor: '#854442',
        borderLeftWidth: 2,
        borderRightColor: '#854442',
        borderRightWidth: 2
    },
    tableCell: {
        paddingHorizontal: 8,
        justifyContent: 'center',
        backgroundColor: 'transparent'
    },
    headerCell: {
        paddingVertical: 8,
    },
    headerText: {
        fontSize: 16,
        fontWeight: 'bold',
        color: '#874E3B',
        textAlign: 'center',
    },
    textInput: {
        borderWidth: 1,
        borderColor: '#854442',
        borderRadius: 4,
        padding: 8,
        fontSize: 14,
        color: '#5A3921',
        backgroundColor: '#FFFEEA',
        textAlign: 'center',
    },
    totalLabel: {
        fontSize: 16,
        fontWeight: 'bold',
        color: '#874E3B',
        textAlign: 'center',
    },
    totalValue: {
        fontSize: 16,
        fontWeight: 'bold',
        color: '#16A34A',
        textAlign: 'center',
    },
    addButton: {
        width: 32,
        height: 32,
        borderRadius: 16,
        backgroundColor: '#F0FDF4',
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#16A34A',
    },
    removeButton: {
        width: 28,
        height: 28,
        borderRadius: 14,
        backgroundColor: '#FEF2F2',
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#DC2626',
    },
    cancelButton: {
        backgroundColor: '#F5E6D3',
        borderWidth: 1,
        borderColor: '#854442',
    },
    saveButton: {
        backgroundColor: '#874E3B',
        borderWidth: 1,
        borderColor: '#874E3B',
    },
    saveButtonDisabled: {
        backgroundColor: '#C4A484',
        borderColor: '#C4A484',
    },
    cancelButtonText: {
        color: '#874E3B',
        fontWeight: 'bold',
        fontSize: 16,
    },
    saveButtonText: {
        color: '#FFFEEA',
        fontWeight: 'bold',
        fontSize: 16,
    },
    // ✅ NEW: PREVIEW MODAL STYLES
    previewModalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.5)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 20,
    },
    previewModalContainer: {
        width: '90%',
        maxHeight: '80%',
        backgroundColor: '#FFFEEA',
        borderRadius: 12,
        borderWidth: 2,
        borderColor: '#854442',
        overflow: 'hidden',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 8,
        elevation: 10,
    },
    previewModalHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: 16,
        borderBottomWidth: 1,
        borderBottomColor: '#E8D8C8',
        backgroundColor: '#F5E6D3',
    },
    previewModalTitle: {
        fontSize: 18,
        fontWeight: 'bold',
        color: '#874E3B',
        fontFamily: 'LobsterTwoRegular',
    },
    previewModalSubtitle: {
        fontSize: 11,
        color: '#8B7355',
        fontStyle: 'italic',
        marginTop: 2,
    },
    previewCloseButton: {
        width: 32,
        height: 32,
        borderRadius: 16,
        backgroundColor: '#FFFEEA',
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#854442',
    },
    previewScrollView: {
        maxHeight: 400,
        padding: 16,
        backgroundColor: '#FFFFFF',
    },
    previewText: {
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
        fontSize: 12,
        color: '#000000',
        lineHeight: 18,
        backgroundColor: '#FFFFFF',
    },
    previewModalActions: {
        flexDirection: 'row',
        justifyContent: 'flex-end',
        gap: 12,
        padding: 16,
        borderTopWidth: 1,
        borderTopColor: '#E8D8C8',
        backgroundColor: '#F5E6D3',
    },
    previewCancelButton: {
        paddingHorizontal: 20,
        paddingVertical: 10,
        borderRadius: 6,
        backgroundColor: '#E8D8C8',
        borderWidth: 1,
        borderColor: '#854442',
    },
    previewCancelButtonText: {
        color: '#854442',
        fontSize: 14,
        fontWeight: 'bold',
    },
    previewPrintButton: {
        paddingHorizontal: 20,
        paddingVertical: 10,
        borderRadius: 6,
        backgroundColor: '#854442',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
    },
    previewPrintButtonDisabled: {
        backgroundColor: '#C4A484',
    },
    previewPrintButtonText: {
        color: '#FFFEEA',
        fontSize: 14,
        fontWeight: 'bold',
    },
});