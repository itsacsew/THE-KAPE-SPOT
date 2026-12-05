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
import { useFocusEffect } from '@react-navigation/native';
import React from 'react';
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
import ReactNativeBlobUtil from 'react-native-blob-util';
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
}

interface CupItem {
    id: string;
    name: string;
    stocks: number;
    size?: string;
    status?: boolean;
}

interface PackageItem {
    id: string;
    name: string;
    category: string;
    stocks: number;
    items?: any[];
}

interface OrderData {
    orderId: string;
    customerName: string;
    items: any[];
    subtotal: number;
    total: number;
    timestamp: string;
    status: 'unpaid' | 'paid' | 'cancelled';
    firebaseId?: string;
    created_at?: string;
    updated_at?: string;
    order_type?: string;
    notes?: string;
    cups_used?: number;
    paymentMethod?: 'cash' | 'e-wallet';
    cashAmount?: number;
    change?: number;
    referenceNumber?: string;
}

interface GroupedLogItem {
    name: string;
    totalQuantity: number;
    price: number;
    totalSales: number;
    dates: string[];
}

type PreviewType = 'food' | 'cups' | 'stocks' | 'log' | null;

export default function OthersScreen() {
    const [isBluetoothConnected, setIsBluetoothConnected] = useState<boolean>(false);
    const [bluetoothDeviceName, setBluetoothDeviceName] = useState<string>('');
    const [bluetoothConnection, setBluetoothConnection] = useState<BluetoothConnection | null>(null);

    // Expenses Modal
    const [expensesModalVisible, setExpensesModalVisible] = useState(false);
    const [allExpenses, setAllExpenses] = useState<ExpenseDocument[]>([]);
    const [loadingExpenses, setLoadingExpenses] = useState(false);

    // Expense Entry Modal
    const [modalVisible, setModalVisible] = useState(false);
    const [savingExpense, setSavingExpense] = useState(false);
    const [expenseRows, setExpenseRows] = useState([{ description: '', cost: '' }]);

    // Printing states
    const [isPrinting, setIsPrinting] = useState(false);
    const [isExporting, setIsExporting] = useState(false);
    // ✅ Separate state for expenses CSV export (modal-specific)
    const [exportingExpenses, setExportingExpenses] = useState(false);

    // Preview Modal states
    const [previewModalVisible, setPreviewModalVisible] = useState(false);
    const [previewContent, setPreviewContent] = useState<string>('');
    const [previewType, setPreviewType] = useState<PreviewType>(null);
    const [generatingPreview, setGeneratingPreview] = useState(false);

    // Log/Order states
    const [logOrders, setLogOrders] = useState<OrderData[]>([]);
    const [loadingLog, setLoadingLog] = useState(false);

    const db = getFirestore(app);

    // ==========================================
    // ✅ Check Bluetooth connection directly from BLE native module
    // ==========================================
    useEffect(() => {
        const checkBluetoothConnection = async () => {
            try {
                try {
                    await BleManager.checkState();
                } catch {
                    await BleManager.start({ showAlert: false });
                }

                const connected: any[] = await BleManager.getConnectedPeripherals([]);

                if (connected && connected.length > 0) {
                    const dev = connected[0];
                    const connectionData: BluetoothConnection = {
                        connected: true,
                        deviceName: dev.name || 'Bluetooth Device',
                        peripheralId: dev.id || '',
                        serviceId: '',
                        connectedAt: new Date().toISOString(),
                    };
                    setIsBluetoothConnected(true);
                    setBluetoothDeviceName(connectionData.deviceName);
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

    useFocusEffect(
        React.useCallback(() => {
            loadAllExpenses();
            loadLogOrders();
        }, [])
    );

    // ==========================================
    // EXPENSES FUNCTIONS (Firebase only)
    // ==========================================
    const loadAllExpenses = async () => {
        setLoadingExpenses(true);
        try {
            const expensesCollection = collection(db, 'expenses');
            const expensesQuery = query(
                expensesCollection,
                orderBy('timestamp', 'desc')
            );

            const expensesSnapshot = await getDocs(expensesQuery);

            const expensesData: ExpenseDocument[] = expensesSnapshot.docs.map(docSnap => {
                const data = docSnap.data();
                return {
                    id: docSnap.id,
                    expenses: data.expenses || [],
                    total: data.total || 0,
                    timestamp: data.timestamp,
                    createdAt: data.timestamp?.toDate?.()?.toISOString() || new Date().toISOString()
                };
            });

            setAllExpenses(expensesData);
        } catch (error) {
            console.error('❌ Error loading expenses:', error);
            Alert.alert('Error', 'Failed to load expenses from Firebase.');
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
    // ✅ DELETE ALL EXPENSES
    // ==========================================
    const deleteAllExpenses = () => {
        if (allExpenses.length === 0) {
            Alert.alert('No Data', 'There are no expenses to delete.');
            return;
        }

        Alert.alert(
            'Delete All Expenses',
            `Are you sure you want to delete ALL ${allExpenses.length} expense batch(es) from Firebase? This action cannot be undone.`,
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Delete All',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            const expensesCollection = collection(db, 'expenses');
                            const snapshot = await getDocs(expensesCollection);

                            let deletedCount = 0;
                            const deletePromises = snapshot.docs.map(async (document) => {
                                await deleteDoc(doc(db, 'expenses', document.id));
                                deletedCount++;
                            });
                            await Promise.all(deletePromises);

                            setAllExpenses([]);
                            Alert.alert('Success', `Deleted ${deletedCount} expense batch(es) from Firebase.`);
                        } catch (error) {
                            console.error('❌ Error deleting expenses:', error);
                            Alert.alert('Error', 'Failed to delete expenses.');
                        }
                    }
                }
            ]
        );
    };

    // ==========================================
    // ✅ EXPORT ALL EXPENSES TO CSV
    // ==========================================
    const generateExpensesCSV = (expenses: ExpenseDocument[]): string => {
        const generatedDate = new Date().toLocaleString();

        let csvContent = `EXPENSES REPORT\n`;
        csvContent += `Generated on: ${generatedDate}\n`;
        csvContent += `==================================================\n\n`;

        let grandTotal = 0;
        let totalItems = 0;

        expenses.forEach((expenseDoc, docIndex) => {
            const batchNumber = docIndex + 1;
            const batchDate = expenseDoc.createdAt ?
                new Date(expenseDoc.createdAt).toLocaleString() : 'Unknown Date';

            csvContent += `BATCH ${batchNumber}\n`;
            csvContent += `Date: ${batchDate}\n`;
            csvContent += `----------------------------------------\n`;
            csvContent += `Item,Cost\n`;

            expenseDoc.expenses.forEach((expense) => {
                const description = expense.description.replace(/,/g, ' ');
                const cost = `₱${expense.cost.toFixed(2)}`;
                csvContent += `${description},${cost}\n`;
                totalItems++;
            });

            csvContent += `----------------------------------------\n`;
            csvContent += `Batch Total:,₱${expenseDoc.total.toFixed(2)}\n\n`;
            grandTotal += expenseDoc.total;
        });

        csvContent += `==================================================\n`;
        csvContent += `GRAND TOTAL:,₱${grandTotal.toFixed(2)}\n`;
        csvContent += `Total Batches:,${expenses.length}\n`;
        csvContent += `Total Items:,${totalItems}\n`;
        csvContent += `==================================================\n`;
        csvContent += `Export Date:,${new Date().toLocaleString()}\n`;
        csvContent += `Generated By:,KapeSpot POS\n`;

        return csvContent;
    };

    const downloadFileNow = async (filePath: string, fileName: string) => {
        try {
            const exists = await ReactNativeBlobUtil.fs.exists(filePath);

            if (!exists) {
                Alert.alert('Error', 'File not found. Please export again.');
                return;
            }

            if (Platform.OS === 'android') {
                await ReactNativeBlobUtil.android.addCompleteDownload({
                    title: fileName,
                    description: 'KapeSpot Expenses Report',
                    mime: 'text/csv',
                    path: filePath,
                    showNotification: true,
                });

                Alert.alert(
                    '✅ Download Complete!',
                    `File saved to:\n📂 ${filePath}\n\nCheck your File Manager or Downloads app.`,
                    [{ text: 'OK' }]
                );
            } else {
                await Sharing.shareAsync(filePath, {
                    mimeType: 'text/csv',
                    dialogTitle: 'Save CSV Report',
                    UTI: 'public.comma-separated-values-text'
                });
            }

        } catch (error: any) {
            Alert.alert('Download Failed', error?.message || 'Unable to download file');
        }
    };

    const exportExpensesToCSV = async () => {
        if (allExpenses.length === 0) {
            Alert.alert('No Data', 'There are no expenses to export.');
            return;
        }

        setExportingExpenses(true);

        try {
            if (Platform.OS === 'android') {
                const androidVersion = parseInt(String(Platform.Version), 10);

                if (androidVersion < 29) {
                    const granted = await PermissionsAndroid.request(
                        PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE,
                        {
                            title: 'Storage Permission',
                            message: 'App needs permission to save CSV files to Downloads folder',
                            buttonPositive: 'OK',
                            buttonNegative: 'Cancel',
                        }
                    );
                    if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
                        Alert.alert('Permission Denied', 'Cannot save file without storage permission.');
                        setExportingExpenses(false);
                        return;
                    }
                }
            }

            const csvContent = generateExpensesCSV(allExpenses);
            const timestamp = new Date().toISOString().split('T')[0];
            const fileName = `KapeSpot_Expenses_Report_${timestamp}.csv`;

            let filePath = '';

            if (Platform.OS === 'android') {
                const possiblePaths = [
                    '/storage/Download',
                    ReactNativeBlobUtil.fs.dirs.DownloadDir,
                ];

                let workingPath = '';
                for (const path of possiblePaths) {
                    try {
                        const folderExists = await ReactNativeBlobUtil.fs.exists(path);
                        if (folderExists) {
                            workingPath = path;
                            break;
                        }
                    } catch (e) {}
                }

                if (!workingPath) {
                    workingPath = '/storage/Download';
                    try {
                        await ReactNativeBlobUtil.fs.mkdir(workingPath);
                    } catch (e) {}
                }

                filePath = `${workingPath}/${fileName}`;
            } else {
                const dirs = ReactNativeBlobUtil.fs.dirs;
                filePath = `${dirs.DocumentDir}/${fileName}`;
            }

            await ReactNativeBlobUtil.fs.writeFile(filePath, csvContent, 'utf8');

            const fileExists = await ReactNativeBlobUtil.fs.exists(filePath);

            if (!fileExists) {
                throw new Error('File save failed - file not found after write');
            }

            const grandTotal = getAllExpensesTotal();
            const totalBatches = allExpenses.length;
            const totalItems = allExpenses.reduce((total, doc) => total + doc.expenses.length, 0);

            Alert.alert(
                '✅ Export Successful!',
                `📊 ${totalBatches} batches\n📝 ${totalItems} items\n💰 ₱${grandTotal.toFixed(2)}\n\n📄 ${fileName}\n📂 storage/Download/`,
                [
                    {
                        text: '💾 DOWNLOAD FILE',
                        onPress: () => downloadFileNow(filePath, fileName)
                    },
                    {
                        text: 'OK',
                        style: 'default'
                    }
                ]
            );

        } catch (error: any) {
            Alert.alert('Export Failed', error?.message || 'Unknown error occurred');
        } finally {
            setExportingExpenses(false);
        }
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
    // LOG/ORDER FUNCTIONS (Firebase only)
    // ==========================================
    const loadLogOrders = async () => {
        setLoadingLog(true);
        try {
            const ordersCollection = collection(db, 'orders');
            const ordersQuery = query(ordersCollection, orderBy('updated_at', 'desc'));
            const snapshot = await getDocs(ordersQuery);

            const allOrders: OrderData[] = snapshot.docs.map(docSnap => {
                const d = docSnap.data();
                return {
                    orderId: d.orderId || docSnap.id,
                    customerName: d.customerName || 'Unknown',
                    items: d.items || [],
                    subtotal: Number(d.subtotal) || 0,
                    total: Number(d.total) || 0,
                    timestamp: d.timestamp || d.created_at || new Date().toISOString(),
                    status: d.status || 'unpaid',
                    firebaseId: docSnap.id,
                    created_at: d.created_at,
                    updated_at: d.updated_at,
                    order_type: d.order_type,
                    notes: d.notes || '',
                    cups_used: d.cups_used,
                    paymentMethod: d.payment_method || d.paymentMethod,
                    cashAmount: d.cash_amount || d.cashAmount,
                    change: d.change_amount || d.change,
                    referenceNumber: d.reference_number || d.referenceNumber
                };
            });

            allOrders.sort((a, b) => {
                const tA = new Date(a.updated_at || a.timestamp || a.created_at || 0).getTime();
                const tB = new Date(b.updated_at || b.timestamp || b.created_at || 0).getTime();
                return tB - tA;
            });

            setLogOrders(allOrders);
        } catch (error) {
            console.error('❌ Error loading log orders:', error);
            Alert.alert('Error', 'Failed to load orders from Firebase.');
            setLogOrders([]);
        } finally {
            setLoadingLog(false);
        }
    };

    const deleteAllLogOrders = async () => {
        Alert.alert(
            'Delete All Orders',
            'Are you sure you want to delete ALL orders from Firebase? This action cannot be undone.',
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Delete All',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            const ordersCollection = collection(db, 'orders');
                            const snapshot = await getDocs(ordersCollection);
                            let deletedCount = 0;
                            const deletePromises = snapshot.docs.map(async (document) => {
                                await deleteDoc(doc(db, 'orders', document.id));
                                deletedCount++;
                            });
                            await Promise.all(deletePromises);

                            Alert.alert('Success', `Deleted ${deletedCount} orders from Firebase.`);
                            setLogOrders([]);
                        } catch (error) {
                            console.error('❌ Error deleting orders:', error);
                            Alert.alert('Error', 'Failed to delete orders.');
                        }
                    }
                }
            ]
        );
    };

    // ==========================================
    // GROUPED & SORTED items (DONE orders only)
    // ==========================================
    const buildGroupedLogItems = (): GroupedLogItem[] => {
        const itemsMap = new Map<string, GroupedLogItem>();

        logOrders.forEach(order => {
            if (order.status !== 'paid') return;

            const orderDate = new Date(order.timestamp).toLocaleDateString();

            (order.items || []).forEach((item: any) => {
                if (!item || item.cancelled) return;

                const rawName = (item.name || '').trim();
                if (!rawName) return;

                const key = rawName.toLowerCase();
                const qty = Number(item.quantity) || 0;
                const price = Number(item.price) || 0;
                if (qty <= 0) return;

                if (itemsMap.has(key)) {
                    const existing = itemsMap.get(key)!;
                    existing.totalQuantity += qty;
                    existing.totalSales += price * qty;
                    if (!existing.dates.includes(orderDate)) {
                        existing.dates.push(orderDate);
                    }
                } else {
                    itemsMap.set(key, {
                        name: rawName,
                        totalQuantity: qty,
                        price: price,
                        totalSales: price * qty,
                        dates: [orderDate]
                    });
                }
            });
        });

        return Array.from(itemsMap.values()).sort((a, b) =>
            a.name.localeCompare(b.name)
        );
    };

    // ==========================================
    // Build Log CSV — same format as Print/Preview
    // ==========================================
    const buildLogCSV = (): string => {
        const groupedItems = buildGroupedLogItems();

        if (groupedItems.length === 0) {
            return 'ITEMS,QNTY,PRICE OF THE ITEM,TOTAL SALES,DATE ORDERED\n(No DONE orders)\n';
        }

        let csv = 'ITEMS,QNTY,PRICE OF THE ITEM,TOTAL SALES,DATE ORDERED\n';

        let grandTotalSales = 0;
        let totalQuantity = 0;

        groupedItems.forEach((item) => {
            const cleanItemName = item.name
                .replace(/,/g, ' ')
                .replace(/"/g, "'")
                .replace(/\n/g, ' ')
                .replace(/\r/g, ' ')
                .trim();

            const datesString = item.dates.join(', ');

            csv += `"${cleanItemName}","${item.totalQuantity}","₱${item.price.toFixed(2)}","₱${item.totalSales.toFixed(2)}","${datesString}"\n`;

            grandTotalSales += item.totalSales;
            totalQuantity += item.totalQuantity;
        });

        csv += '\n';
        csv += '"SUMMARY","","","",""\n';
        csv += `"Total Unique Items","${groupedItems.length}","","",""\n`;
        csv += `"Total Quantity Sold","${totalQuantity}","","",""\n`;
        csv += `"Grand Total Sales","","","","₱${grandTotalSales.toFixed(2)}"\n`;
        csv += `"Export Date","${new Date().toLocaleDateString()}","","",""\n`;
        csv += `"Generated By","KapeSpot POS","","",""\n`;

        return csv;
    };

    // ==========================================
    // Build Log Receipt (PRINT & PREVIEW)
    // ==========================================
    const buildLogReceipt = (): string => {
        const groupedItems = buildGroupedLogItems();

        if (groupedItems.length === 0) {
            return '\n\n    KAPESPOT ORDER LOG\n==============================\n   (No DONE orders)\n==============================\n\n\n';
        }

        const currentDate = new Date().toLocaleDateString();
        const currentTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

        let receipt = `\n\n    KAPESPOT ORDER LOG\n`;
        receipt += `==============================\n`;
        receipt += `Date: ${currentDate} ${currentTime}\n`;
        receipt += `==============================\n\n`;
        receipt += `ITEM          QTY  PRICE  TOTAL\n`;
        receipt += `------------------------------\n`;

        let grandTotalSales = 0;
        let totalQuantity = 0;

        groupedItems.forEach((item) => {
            let itemName = item.name;
            if (itemName.length > 14) {
                itemName = itemName.substring(0, 11) + '...';
            }

            const qty = item.totalQuantity.toString().padStart(3, ' ');
            const price = item.price.toFixed(2);
            const total = item.totalSales.toFixed(2);

            receipt += `${itemName.padEnd(15, ' ')}${qty}  ${price.padStart(5, ' ')} ${total.padStart(6, ' ')}\n`;

            grandTotalSales += item.totalSales;
            totalQuantity += item.totalQuantity;
        });

        receipt += `------------------------------\n`;
        receipt += `Unique Items: ${groupedItems.length}\n`;
        receipt += `Total Qty Sold: ${totalQuantity}\n`;
        receipt += `GRAND TOTAL: ₱${grandTotalSales.toFixed(2)}\n`;
        receipt += `==============================\n\n`;
        receipt += `   END OF ORDER LOG\n\n\n`;

        return receipt;
    };

    // ==========================================
    // TODAY CONSUMED MAP (Firebase only)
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
            const ordersCollection = collection(db, 'orders');
            const snapshot = await getDocs(ordersCollection);
            allOrders = snapshot.docs.map(d => ({ ...d.data(), firebaseId: d.id }));
        } catch (err) {
            console.error('❌ Error loading orders for today consumption:', err);
            allOrders = [];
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
    // BUILD FOOD ITEMS RECEIPT (today's consumption)
    // ==========================================
    const buildFoodItemsReceipt = async (): Promise<string> => {
        let items: MenuItem[] = [];

        const itemsCollection = collection(db, 'items');
        const itemsSnapshot = await getDocs(itemsCollection);
        items = itemsSnapshot.docs.map(docSnap => ({
            id: docSnap.id,
            code: docSnap.data().code || '',
            name: docSnap.data().name || '',
            price: docSnap.data().price || 0,
            category: docSnap.data().category || 'Uncategorized',
            stocks: docSnap.data().stocks || 0,
            sales: docSnap.data().sales || 0,
            status: docSnap.data().status !== false
        }));

        if (items.length === 0) return '';

        const consumedMap = await getTodayConsumedMap();
        const currentDate = new Date().toLocaleDateString();
        const currentTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

        let receipt = `\n\n      KAPESPOT INVENTORY\n`;
        receipt += `==============================\n`;
        receipt += `Date: ${currentDate} ${currentTime}\n`;
        receipt += `(Present Day Only)\n`;
        receipt += `==============================\n\n`;
        receipt += `ITEM NAME         STOCKS  CONSUME\n`;
        receipt += `------------------------------\n`;

        let printedCount = 0;

        items.forEach((item) => {
            const key = (item.name || '').trim().toLowerCase();
            const todayConsume = consumedMap[key] || 0;
            if (todayConsume <= 0) return;

            printedCount++;

            let itemName = item.name.substring(0, 16);
            if (item.name.length > 16) {
                itemName = item.name.substring(0, 13) + '...';
            }

            const stocks = item.stocks.toString().padStart(6, ' ');
            const consume = todayConsume.toString().padStart(7, ' ');

            receipt += `${itemName.padEnd(18, ' ')}${stocks} ${consume}\n`;
        });

        if (printedCount === 0) {
            receipt += `   (No consumption today)\n`;
        }

        receipt += `------------------------------\n`;
        receipt += `Items with consumption: ${printedCount}\n`;
        receipt += `==============================\n\n`;
        receipt += `   END OF INVENTORY REPORT\n\n\n`;

        return receipt;
    };

    // Build Food CSV
    const buildFoodItemsCSV = async (): Promise<string> => {
        let items: MenuItem[] = [];

        const itemsCollection = collection(db, 'items');
        const snapshot = await getDocs(itemsCollection);
        items = snapshot.docs.map(docSnap => ({
            id: docSnap.id,
            code: docSnap.data().code || '',
            name: docSnap.data().name || '',
            price: docSnap.data().price || 0,
            category: docSnap.data().category || 'Uncategorized',
            stocks: docSnap.data().stocks || 0,
            sales: docSnap.data().sales || 0,
            status: docSnap.data().status !== false
        }));

        const consumedMap = await getTodayConsumedMap();
        const currentDate = new Date().toLocaleDateString();
        const currentTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

        let csv = `KAPESPOT INVENTORY\n`;
        csv += `==============================\n`;
        csv += `Date: ${currentDate} ${currentTime}\n`;
        csv += `==============================\n\n`;
        csv += `ITEM NAME,STOCKS,CONSUME\n`;
        csv += `------------------------------\n`;

        let count = 0;
        items.forEach((item) => {
            const key = (item.name || '').trim().toLowerCase();
            const todayConsume = consumedMap[key] || 0;
            if (todayConsume <= 0) return;
            count++;

            const cleanName = (item.name || '').replace(/,/g, ' ').replace(/"/g, "'");
            csv += `"${cleanName}","${item.stocks}","${todayConsume}"\n`;
        });

        csv += `------------------------------\n`;
        csv += `Items with consumption,${count}\n`;
        csv += `==============================\n\n`;
        csv += `   END OF INVENTORY REPORT\n`;

        return csv;
    };

    // ==========================================
    // BUILD CUPS RECEIPT (Firebase only)
    // ==========================================
    const buildCupsReceipt = async (): Promise<string> => {
        let cups: CupItem[] = [];

        const cupsCollection = collection(db, 'cups');
        const snapshot = await getDocs(cupsCollection);
        cups = snapshot.docs.map(docSnap => ({
            id: docSnap.id,
            name: docSnap.data().name || '',
            size: docSnap.data().size || '',
            stocks: docSnap.data().stocks || 0,
            status: docSnap.data().status !== false
        }));

        if (cups.length === 0) return '';

        const currentDate = new Date().toLocaleDateString();
        const currentTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

        let receipt = `\n\n       KAPESPOT CUPS\n`;
        receipt += `==============================\n`;
        receipt += `Date: ${currentDate} ${currentTime}\n`;
        receipt += `==============================\n\n`;
        receipt += `CUP NAME          SIZE    STOCKS\n`;
        receipt += `------------------------------\n`;

        cups.forEach((cup) => {
            let cupName = cup.name.substring(0, 16);
            if (cup.name.length > 16) cupName = cup.name.substring(0, 13) + '...';
            const size = (cup.size || 'N/A').padEnd(7, ' ');
            const stocks = cup.stocks.toString().padStart(6, ' ');
            receipt += `${cupName.padEnd(18, ' ')}${size} ${stocks}\n`;
        });

        receipt += `------------------------------\n`;
        receipt += `Total Cups: ${cups.length}\n`;
        receipt += `==============================\n\n`;
        receipt += `   END OF CUPS REPORT\n\n\n`;

        return receipt;
    };

    // Build Cups CSV
    const buildCupsCSV = async (): Promise<string> => {
        let cups: CupItem[] = [];

        const cupsCollection = collection(db, 'cups');
        const snapshot = await getDocs(cupsCollection);
        cups = snapshot.docs.map(docSnap => ({
            id: docSnap.id,
            name: docSnap.data().name || '',
            size: docSnap.data().size || '',
            stocks: docSnap.data().stocks || 0,
            status: docSnap.data().status !== false
        }));

        const currentDate = new Date().toLocaleDateString();
        const currentTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

        let csv = `KAPESPOT CUPS\n`;
        csv += `==============================\n`;
        csv += `Date: ${currentDate} ${currentTime}\n`;
        csv += `==============================\n\n`;
        csv += `CUP NAME,SIZE,STOCKS\n`;
        csv += `------------------------------\n`;

        cups.forEach((cup) => {
            const cleanName = (cup.name || '').replace(/,/g, ' ').replace(/"/g, "'");
            csv += `"${cleanName}","${cup.size || 'N/A'}","${cup.stocks}"\n`;
        });

        csv += `------------------------------\n`;
        csv += `Total Cups,${cups.length}\n`;
        csv += `==============================\n\n`;
        csv += `   END OF CUPS REPORT\n`;

        return csv;
    };

    // ==========================================
    // BUILD STOCKS RECEIPT (Firebase only)
    // ==========================================
    const buildStocksReceipt = async (): Promise<string> => {
        let packages: PackageItem[] = [];

        const packagesCollection = collection(db, 'packages');
        const snapshot = await getDocs(packagesCollection);
        packages = snapshot.docs.map(docSnap => ({
            id: docSnap.id,
            name: docSnap.data().name || '',
            category: docSnap.data().category || 'Uncategorized',
            stocks: docSnap.data().stocks || 0,
            items: docSnap.data().items || []
        }));

        if (packages.length === 0) return '';

        const currentDate = new Date().toLocaleDateString();
        const currentTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

        let receipt = `\n\n       KAPESPOT\n`;
        receipt += `       STOCKS\n`;
        receipt += `==============================\n`;
        receipt += `Date: ${currentDate} ${currentTime}\n`;
        receipt += `==============================\n\n`;

        packages.forEach((pkg) => {
            receipt += `NAME : ${pkg.name}\n`;
            receipt += `CATEGORY : ${pkg.category}\n`;
            receipt += `ITEM NAME : ${pkg.items?.map((i: any) => i.name).join(', ') || 'N/A'}\n`;
            receipt += `STOCKS : ${pkg.stocks}\n`;
            receipt += `------------------------------\n`;
        });

        receipt += `==============================\n`;
        receipt += `Total Packages: ${packages.length}\n`;
        receipt += `==============================\n\n`;
        receipt += `   END OF STOCKS REPORT\n\n\n`;

        return receipt;
    };

    // Build Stocks CSV
    const buildStocksCSV = async (): Promise<string> => {
        let packages: PackageItem[] = [];

        const packagesCollection = collection(db, 'packages');
        const snapshot = await getDocs(packagesCollection);
        packages = snapshot.docs.map(docSnap => ({
            id: docSnap.id,
            name: docSnap.data().name || '',
            category: docSnap.data().category || 'Uncategorized',
            stocks: docSnap.data().stocks || 0,
            items: docSnap.data().items || []
        }));

        const currentDate = new Date().toLocaleDateString();
        const currentTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

        let csv = `KAPESPOT STOCKS\n`;
        csv += `==============================\n`;
        csv += `Date: ${currentDate} ${currentTime}\n`;
        csv += `==============================\n\n`;
        csv += `NAME,CATEGORY,ITEM NAME,STOCKS\n`;
        csv += `------------------------------\n`;

        packages.forEach((pkg) => {
            const cleanName = (pkg.name || '').replace(/,/g, ' ').replace(/"/g, "'");
            const cleanCat = (pkg.category || '').replace(/,/g, ' ').replace(/"/g, "'");
            const itemNames = (pkg.items || []).map((i: any) => i.name).join(' | ').replace(/,/g, ' ');
            csv += `"${cleanName}","${cleanCat}","${itemNames}","${pkg.stocks}"\n`;
        });

        csv += `------------------------------\n`;
        csv += `Total Packages,${packages.length}\n`;
        csv += `==============================\n\n`;
        csv += `   END OF STOCKS REPORT\n`;

        return csv;
    };

    // ==========================================
    // EXPORT CSV HELPER
    // ==========================================
    const exportCSVFile = async (csvContent: string, fileName: string) => {
        setIsExporting(true);
        try {
            if (Platform.OS === 'android') {
                const androidVersion = parseInt(String(Platform.Version), 10);
                if (androidVersion < 29) {
                    const granted = await PermissionsAndroid.request(
                        PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE
                    );
                    if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
                        Alert.alert('Permission Denied', 'Cannot save file without storage permission.');
                        return;
                    }
                }
            }

            let filePath = '';
            if (Platform.OS === 'android') {
                const possiblePaths = [
                    '/storage/Download',
                    ReactNativeBlobUtil.fs.dirs.DownloadDir
                ];
                let workingPath = '';
                for (const path of possiblePaths) {
                    try {
                        const exists = await ReactNativeBlobUtil.fs.exists(path);
                        if (exists) {
                            workingPath = path;
                            break;
                        }
                    } catch {}
                }
                if (!workingPath) {
                    workingPath = '/storage/Download';
                    try { await ReactNativeBlobUtil.fs.mkdir(workingPath); } catch {}
                }
                filePath = `${workingPath}/${fileName}`;
            } else {
                filePath = `${ReactNativeBlobUtil.fs.dirs.DocumentDir}/${fileName}`;
            }

            await ReactNativeBlobUtil.fs.writeFile(filePath, csvContent, 'utf8');

            const exists = await ReactNativeBlobUtil.fs.exists(filePath);
            if (!exists) throw new Error('File save failed');

            Alert.alert(
                '✅ Export Successful!',
                `📄 ${fileName}\n📂 storage/Download/`,
                [
                    {
                        text: '💾 DOWNLOAD FILE',
                        onPress: async () => {
                            try {
                                if (Platform.OS === 'android') {
                                    await ReactNativeBlobUtil.android.addCompleteDownload({
                                        title: fileName,
                                        description: 'KapeSpot Report',
                                        mime: 'text/csv',
                                        path: filePath,
                                        showNotification: true
                                    });
                                    Alert.alert('✅ Download Complete!', `File saved to:\n📂 ${filePath}`);
                                } else {
                                    await Sharing.shareAsync(filePath, {
                                        mimeType: 'text/csv',
                                        dialogTitle: 'Save CSV Report'
                                    });
                                }
                            } catch (err: any) {
                                Alert.alert('Download Failed', err?.message || 'Unable to download');
                            }
                        }
                    },
                    { text: 'OK' }
                ]
            );
        } catch (err: any) {
            console.error('Export error:', err);
            Alert.alert('Export Failed', err?.message || 'Unknown error');
        } finally {
            setIsExporting(false);
        }
    };

    // ==========================================
    // PRINTING FUNCTIONS
    // ==========================================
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
                const batchDate = expenseDoc.createdAt
                    ? new Date(expenseDoc.createdAt).toLocaleDateString()
                    : 'Unknown Date';
                const batchTime = expenseDoc.createdAt
                    ? new Date(expenseDoc.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                    : 'Unknown Time';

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
                    if (line.length < targetLength) line += ' '.repeat(targetLength - line.length);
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
            Alert.alert('Print Error', 'Failed to print all expenses.');
        } finally {
            setIsPrinting(false);
        }
    };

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

    const printCups = async () => {
        if (!isBluetoothConnected || !bluetoothConnection) {
            Alert.alert('Bluetooth Not Connected', 'Please connect to a Bluetooth printer first in Settings.');
            return;
        }
        setIsPrinting(true);
        try {
            const receiptContent = await buildCupsReceipt();
            if (!receiptContent) {
                Alert.alert('No Data', 'There are no cups to print.');
                return;
            }
            await sendToBluetoothPrinter(receiptContent);
        } catch (error) {
            console.error('❌ Error printing cups:', error);
            Alert.alert('Print Error', 'Failed to print cups.');
        } finally {
            setIsPrinting(false);
        }
    };

    const printStocks = async () => {
        if (!isBluetoothConnected || !bluetoothConnection) {
            Alert.alert('Bluetooth Not Connected', 'Please connect to a Bluetooth printer first in Settings.');
            return;
        }
        setIsPrinting(true);
        try {
            const receiptContent = await buildStocksReceipt();
            if (!receiptContent) {
                Alert.alert('No Data', 'There are no stocks to print.');
                return;
            }
            await sendToBluetoothPrinter(receiptContent);
        } catch (error) {
            console.error('❌ Error printing stocks:', error);
            Alert.alert('Print Error', 'Failed to print stocks.');
        } finally {
            setIsPrinting(false);
        }
    };

    const printLog = async () => {
        if (!isBluetoothConnected || !bluetoothConnection) {
            Alert.alert('Bluetooth Not Connected', 'Please connect to a Bluetooth printer first in Settings.');
            return;
        }
        if (logOrders.length === 0) {
            Alert.alert('No Data', 'There are no orders to print.');
            return;
        }
        setIsPrinting(true);
        try {
            const receiptContent = buildLogReceipt();
            await sendToBluetoothPrinter(receiptContent);
        } catch (error) {
            console.error('❌ Error printing log:', error);
            Alert.alert('Print Error', 'Failed to print log.');
        } finally {
            setIsPrinting(false);
        }
    };

    // ==========================================
    // PREVIEW FUNCTIONS
    // ==========================================
    const openPreview = async (type: PreviewType) => {
        if (!type) return;
        setGeneratingPreview(true);
        try {
            let content = '';
            if (type === 'food') content = await buildFoodItemsReceipt();
            else if (type === 'cups') content = await buildCupsReceipt();
            else if (type === 'stocks') content = await buildStocksReceipt();
            else if (type === 'log') content = buildLogReceipt();

            if (!content) {
                Alert.alert('No Data', 'There is no data to preview.');
                return;
            }

            setPreviewContent(content);
            setPreviewType(type);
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
        setPreviewType(null);
    };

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
            Alert.alert('Print Error', 'Failed to print.');
        } finally {
            setIsPrinting(false);
        }
    };

    // ==========================================
    // EXPORT TRIGGERS
    // ==========================================
    const exportFoodItems = async () => {
        const csv = await buildFoodItemsCSV();
        const ts = new Date().toISOString().split('T')[0];
        await exportCSVFile(csv, `KapeSpot_FoodItems_${ts}.csv`);
    };

    const exportCups = async () => {
        const csv = await buildCupsCSV();
        const ts = new Date().toISOString().split('T')[0];
        await exportCSVFile(csv, `KapeSpot_Cups_${ts}.csv`);
    };

    const exportStocks = async () => {
        const csv = await buildStocksCSV();
        const ts = new Date().toISOString().split('T')[0];
        await exportCSVFile(csv, `KapeSpot_Stocks_${ts}.csv`);
    };

    const exportLog = async () => {
        if (logOrders.length === 0) {
            Alert.alert('No Data', 'There are no orders to export.');
            return;
        }
        const csv = buildLogCSV();
        const ts = new Date().toISOString().split('T')[0];
        await exportCSVFile(csv, `KapeSpot_Items_Report_${ts}.csv`);
    };

    // ==========================================
    // SHARED PRINT FUNCTION — reads Bluetooth service from Firebase
    // ==========================================
    const sendToBluetoothPrinter = async (data: string) => {
        try {
            if (!isBluetoothConnected || !bluetoothConnection) {
                throw new Error('Bluetooth is not connected.');
            }

            let peripheralId = bluetoothConnection.peripheralId;
            let serviceId = bluetoothConnection.serviceId;
            let transfer = '';

            try {
                const btServiceSnap = await getDocs(collection(db, 'bluetoothService'));
                if (!btServiceSnap.empty) {
                    const docData = btServiceSnap.docs[0].data();
                    peripheralId = docData.peripheralId || peripheralId;
                    serviceId = docData.serviceId || serviceId;
                    transfer = docData.transfer || '';
                }
            } catch (e) {
                console.log('⚠️ Could not read bluetoothService from Firebase:', e);
            }

            if (!peripheralId || !serviceId || !transfer) {
                throw new Error('Bluetooth service config missing. Please reconnect the printer in Settings.');
            }

            try { await BleManager.checkState(); }
            catch { await BleManager.start({ showAlert: false }); }

            const initializePrinter = [0x1B, 0x40];
            const leftAlign = [0x1B, 0x61, 0x00];
            const lineFeed = [0x0A];
            const paperCut = [0x1D, 0x56, 0x41, 0x10];

            const textBytes = Array.from(new TextEncoder().encode(data));
            const CHUNK_SIZE = 100;
            const chunks: number[][] = [];

            chunks.push([...initializePrinter, ...leftAlign, ...textBytes.slice(0, CHUNK_SIZE)]);

            for (let i = CHUNK_SIZE; i < textBytes.length; i += CHUNK_SIZE) {
                chunks.push(textBytes.slice(i, i + CHUNK_SIZE));
            }

            const lastChunk = chunks[chunks.length - 1];
            lastChunk.push(...lineFeed, ...lineFeed, ...paperCut);

            for (let i = 0; i < chunks.length; i++) {
                await BleManager.write(peripheralId, serviceId, transfer, chunks[i], chunks[i].length);
                if (i < chunks.length - 1) await new Promise(r => setTimeout(r, 100));
            }

            Alert.alert('Print Success', 'Report printed successfully!');
        } catch (error) {
            let msg = 'Print failed. ';
            if (error instanceof Error) msg += error.message;
            throw new Error(msg);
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
                                        <TouchableOpacity style={styles.reloadButton} onPress={loadAllExpenses}>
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

                        {/* SALES & EXPENSES */}
                        <ThemedView style={styles.sectionCard}>
                            <ThemedView style={styles.sectionHeader}>
                                <ThemedView style={styles.sectionIconContainer}>
                                    <Feather name="dollar-sign" size={20} color="#16A34A" />
                                </ThemedView>
                                <ThemedText style={styles.sectionTitle}>Sales & Expenses</ThemedText>
                            </ThemedView>

                            <ThemedView style={styles.buttonRow}>
                                <TouchableOpacity style={styles.actionButton} onPress={openExpensesModal}>
                                    <Feather name="list" size={20} color="#FFFEEA" />
                                    <ThemedText style={styles.actionButtonText}>All Expenses</ThemedText>
                                </TouchableOpacity>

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

                            <TouchableOpacity style={[styles.actionButton, styles.addExpenseButton]} onPress={openExpenseModal}>
                                <Feather name="plus" size={20} color="#FFFEEA" />
                                <ThemedText style={styles.actionButtonText}>Add New Expense</ThemedText>
                            </TouchableOpacity>
                        </ThemedView>

                        {/* FOOD ITEMS */}
                        <ThemedView style={styles.sectionCard}>
                            <ThemedView style={styles.sectionHeader}>
                                <ThemedView style={styles.sectionIconContainer}>
                                    <Feather name="coffee" size={20} color="#874E3B" />
                                </ThemedView>
                                <ThemedText style={styles.sectionTitle}>Food Items</ThemedText>
                            </ThemedView>

                            <ThemedView style={styles.buttonRow}>
                                <TouchableOpacity
                                    style={[
                                        styles.actionButton,
                                        styles.previewButton,
                                        generatingPreview && styles.actionButtonDisabled
                                    ]}
                                    onPress={() => openPreview('food')}
                                    disabled={generatingPreview}
                                >
                                    {generatingPreview ? (
                                        <ActivityIndicator size="small" color="#874E3B" />
                                    ) : (
                                        <Feather name="eye" size={20} color="#874E3B" />
                                    )}
                                    <ThemedText style={styles.previewButtonText}>Preview</ThemedText>
                                </TouchableOpacity>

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

                            <TouchableOpacity
                                style={[styles.actionButton, styles.exportButton, isExporting && styles.actionButtonDisabled]}
                                onPress={exportFoodItems}
                                disabled={isExporting}
                            >
                                {isExporting ? (
                                    <ActivityIndicator size="small" color="#FFFEEA" />
                                ) : (
                                    <Feather name="download" size={20} color="#FFFEEA" />
                                )}
                                <ThemedText style={styles.actionButtonText}>Export CSV</ThemedText>
                            </TouchableOpacity>
                        </ThemedView>

                        {/* CUPS */}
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
                                        styles.previewButton,
                                        generatingPreview && styles.actionButtonDisabled
                                    ]}
                                    onPress={() => openPreview('cups')}
                                    disabled={generatingPreview}
                                >
                                    {generatingPreview ? (
                                        <ActivityIndicator size="small" color="#874E3B" />
                                    ) : (
                                        <Feather name="eye" size={20} color="#874E3B" />
                                    )}
                                    <ThemedText style={styles.previewButtonText}>Preview</ThemedText>
                                </TouchableOpacity>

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

                            <TouchableOpacity
                                style={[styles.actionButton, styles.exportButton, isExporting && styles.actionButtonDisabled]}
                                onPress={exportCups}
                                disabled={isExporting}
                            >
                                {isExporting ? (
                                    <ActivityIndicator size="small" color="#FFFEEA" />
                                ) : (
                                    <Feather name="download" size={20} color="#FFFEEA" />
                                )}
                                <ThemedText style={styles.actionButtonText}>Export CSV</ThemedText>
                            </TouchableOpacity>
                        </ThemedView>

                        {/* STOCKS / PACKAGES */}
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
                                        styles.previewButton,
                                        generatingPreview && styles.actionButtonDisabled
                                    ]}
                                    onPress={() => openPreview('stocks')}
                                    disabled={generatingPreview}
                                >
                                    {generatingPreview ? (
                                        <ActivityIndicator size="small" color="#874E3B" />
                                    ) : (
                                        <Feather name="eye" size={20} color="#874E3B" />
                                    )}
                                    <ThemedText style={styles.previewButtonText}>Preview</ThemedText>
                                </TouchableOpacity>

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

                            <TouchableOpacity
                                style={[styles.actionButton, styles.exportButton, isExporting && styles.actionButtonDisabled]}
                                onPress={exportStocks}
                                disabled={isExporting}
                            >
                                {isExporting ? (
                                    <ActivityIndicator size="small" color="#FFFEEA" />
                                ) : (
                                    <Feather name="download" size={20} color="#FFFEEA" />
                                )}
                                <ThemedText style={styles.actionButtonText}>Export CSV</ThemedText>
                            </TouchableOpacity>
                        </ThemedView>

                        {/* LOG / ORDER HISTORY */}
                        <ThemedView style={styles.sectionCard}>
                            <ThemedView style={styles.sectionHeader}>
                                <ThemedView style={styles.sectionIconContainer}>
                                    <Feather name="archive" size={20} color="#854442" />
                                </ThemedView>
                                <ThemedText style={styles.sectionTitle}>Order Log</ThemedText>
                                <TouchableOpacity
                                    style={styles.logRefreshButton}
                                    onPress={loadLogOrders}
                                    disabled={loadingLog}
                                >
                                    {loadingLog ? (
                                        <ActivityIndicator size="small" color="#874E3B" />
                                    ) : (
                                        <Feather name="refresh-cw" size={16} color="#874E3B" />
                                    )}
                                </TouchableOpacity>
                            </ThemedView>

                            <ThemedView style={styles.buttonRow}>
                                <TouchableOpacity
                                    style={[
                                        styles.actionButton,
                                        styles.previewButton,
                                        generatingPreview && styles.actionButtonDisabled
                                    ]}
                                    onPress={() => openPreview('log')}
                                    disabled={generatingPreview || logOrders.length === 0}
                                >
                                    {generatingPreview ? (
                                        <ActivityIndicator size="small" color="#874E3B" />
                                    ) : (
                                        <Feather name="eye" size={20} color="#874E3B" />
                                    )}
                                    <ThemedText style={styles.previewButtonText}>Preview</ThemedText>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    style={[
                                        styles.actionButton,
                                        (!isBluetoothConnected || isPrinting || logOrders.length === 0) && styles.actionButtonDisabled
                                    ]}
                                    onPress={printLog}
                                    disabled={!isBluetoothConnected || isPrinting || logOrders.length === 0}
                                >
                                    {isPrinting ? (
                                        <ActivityIndicator size="small" color="#FFFEEA" />
                                    ) : (
                                        <Feather name="printer" size={20} color="#FFFEEA" />
                                    )}
                                    <ThemedText style={styles.actionButtonText}>Print Log</ThemedText>
                                </TouchableOpacity>
                            </ThemedView>

                            <ThemedView style={styles.buttonRow}>
                                <TouchableOpacity
                                    style={[styles.actionButton, styles.exportButton, isExporting && styles.actionButtonDisabled]}
                                    onPress={exportLog}
                                    disabled={isExporting || logOrders.length === 0}
                                >
                                    {isExporting ? (
                                        <ActivityIndicator size="small" color="#FFFEEA" />
                                    ) : (
                                        <Feather name="download" size={20} color="#FFFEEA" />
                                    )}
                                    <ThemedText style={styles.actionButtonText}>Export CSV</ThemedText>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    style={[styles.actionButton, styles.deleteButton]}
                                    onPress={deleteAllLogOrders}
                                >
                                    <Feather name="trash-2" size={20} color="#FFFEEA" />
                                    <ThemedText style={styles.actionButtonText}>Delete All</ThemedText>
                                </TouchableOpacity>
                            </ThemedView>
                        </ThemedView>
                    </ThemedView>
                </ScrollView>
            </ImageBackground>

            {/* PREVIEW MODAL */}
            <Modal
                visible={previewModalVisible}
                animationType="slide"
                transparent={true}
                onRequestClose={closePreviewModal}
            >
                <ThemedView style={styles.previewModalOverlay}>
                    <ThemedView style={styles.previewModalContainer}>
                        <ThemedView style={styles.previewModalHeader}>
                            <ThemedView style={{ flex: 1 }}>
                                <ThemedText style={styles.previewModalTitle}>Print Preview</ThemedText>
                                <ThemedText style={styles.previewModalSubtitle}>
                                    {previewType === 'food' && 'Food Items — Present Day Consumption'}
                                    {previewType === 'cups' && 'Cups — Full Inventory'}
                                    {previewType === 'stocks' && 'Stocks / Packages'}
                                    {previewType === 'log' && 'Order Log — Grouped Items'}
                                </ThemedText>
                            </ThemedView>
                            <TouchableOpacity style={styles.previewCloseButton} onPress={closePreviewModal}>
                                <Feather name="x" size={20} color="#874E3B" />
                            </TouchableOpacity>
                        </ThemedView>

                        <ScrollView style={styles.previewScrollView} showsVerticalScrollIndicator={true}>
                            <ThemedText style={styles.previewText}>{previewContent}</ThemedText>
                        </ScrollView>

                        <ThemedView style={styles.previewModalActions}>
                            <TouchableOpacity style={styles.previewCancelButton} onPress={closePreviewModal}>
                                <ThemedText style={styles.previewCancelButtonText}>Close</ThemedText>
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
                                        <Feather name="printer" size={16} color="#FFFEEA" style={{ marginRight: 6 }} />
                                        <ThemedText style={styles.previewPrintButtonText}>Print Now</ThemedText>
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
                    <ScrollView contentContainerStyle={styles.modalScrollContainer} showsVerticalScrollIndicator={false}>
                        <ThemedView style={styles.modalContent}>
                            <ThemedView style={styles.modalHeader}>
                                <ThemedView style={styles.modalHeaderLeft}>
                                    <ThemedText style={styles.modalTitle}>All Expenses</ThemedText>
                                    <ThemedText style={styles.expensesCount}>
                                        {allExpenses.length} batch{allExpenses.length !== 1 ? 'es' : ''}
                                    </ThemedText>
                                </ThemedView>
                                <ThemedView style={styles.modalHeaderRight}>
                                    {/* ✅ NEW: Export CSV button */}
                                    <TouchableOpacity
                                        style={[
                                            styles.printButton,
                                            (allExpenses.length === 0 || exportingExpenses) && styles.printButtonDisabled
                                        ]}
                                        onPress={exportExpensesToCSV}
                                        disabled={allExpenses.length === 0 || exportingExpenses}
                                    >
                                        {exportingExpenses ? (
                                            <ActivityIndicator size="small" color="#874E3B" />
                                        ) : (
                                            <Feather
                                                name="download"
                                                size={18}
                                                color={(allExpenses.length === 0) ? "#C4A484" : "#874E3B"}
                                            />
                                        )}
                                    </TouchableOpacity>

                                    {/* Print button */}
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

                                    {/* ✅ NEW: Delete All button */}
                                    <TouchableOpacity
                                        style={[
                                            styles.deleteAllButton,
                                            allExpenses.length === 0 && styles.deleteAllButtonDisabled
                                        ]}
                                        onPress={deleteAllExpenses}
                                        disabled={allExpenses.length === 0}
                                    >
                                        <Feather
                                            name="trash-2"
                                            size={18}
                                            color={allExpenses.length === 0 ? "#C4A484" : "#DC2626"}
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

                                    <ScrollView style={styles.expensesListContainer} showsVerticalScrollIndicator={false}>
                                        {allExpenses.map((expenseDoc, docIndex) => (
                                            <ThemedView key={expenseDoc.id || docIndex} style={styles.expenseDocument}>
                                                <ThemedView style={styles.expenseDocHeader}>
                                                    <ThemedText style={styles.expenseDocDate}>
                                                        {expenseDoc.createdAt
                                                            ? new Date(expenseDoc.createdAt).toLocaleDateString() + ' ' +
                                                              new Date(expenseDoc.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                                                            : 'Unknown Date'}
                                                    </ThemedText>
                                                    <ThemedText style={styles.expenseDocTotal}>
                                                        ₱{expenseDoc.total.toFixed(2)}
                                                    </ThemedText>
                                                </ThemedView>

                                                {expenseDoc.expenses.map((expense, expenseIndex) => (
                                                    <ThemedView key={expenseIndex} style={styles.expenseItem}>
                                                        <ThemedView style={styles.expenseDescription}>
                                                            <ThemedText style={styles.expenseText}>{expense.description}</ThemedText>
                                                        </ThemedView>
                                                        <ThemedView style={styles.expenseCost}>
                                                            <ThemedText style={styles.expenseText}>₱{expense.cost.toFixed(2)}</ThemedText>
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
                    <ScrollView contentContainerStyle={styles.modalScrollContainer} showsVerticalScrollIndicator={false}>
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
                                            />
                                        </ThemedView>
                                        <ThemedView style={[styles.tableCell, { flex: 0.5 }]}>
                                            {expenseRows.length > 1 && (
                                                <TouchableOpacity style={styles.removeButton} onPress={() => removeRow(index)}>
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
                                    <ThemedText style={styles.totalValue}>₱{getTotalExpenses().toFixed(2)}</ThemedText>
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
    container: { flex: 1, backgroundColor: '#FFFEEA' },
    backgroundImage: { flex: 1 },
    scrollContainer: { flex: 1, backgroundColor: 'transparent' },
    content: { flex: 1, padding: 16, backgroundColor: 'transparent' },
    headerContainer: { marginBottom: 16, backgroundColor: 'transparent' },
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
    headerButtons: { flexDirection: 'row', gap: 8, backgroundColor: 'transparent' },
    mainTitle: { fontSize: 28, color: '#854442', fontFamily: 'LobsterTwoItalic' },
    reloadButton: {
        width: 38, height: 38, borderRadius: 8,
        backgroundColor: '#F5E6D3',
        justifyContent: 'center', alignItems: 'center',
        borderWidth: 1, borderColor: '#854442',
    },
    bluetoothStatus: {
        flexDirection: 'row', alignItems: 'center',
        backgroundColor: '#E3F2FD', padding: 8, borderRadius: 6,
        marginBottom: 12, borderWidth: 1, borderColor: '#007AFF',
    },
    bluetoothStatusOffline: {
        flexDirection: 'row', alignItems: 'center',
        backgroundColor: '#FEF2F2', padding: 8, borderRadius: 6,
        marginBottom: 12, borderWidth: 1, borderColor: '#DC2626',
    },
    bluetoothStatusText: { fontSize: 12, color: '#007AFF', marginLeft: 8, fontWeight: '500' },
    bluetoothStatusTextOffline: { fontSize: 12, color: '#DC2626', marginLeft: 8, fontWeight: '500' },
    sectionCard: {
        backgroundColor: 'rgba(223, 204, 175, 0.7)',
        borderRadius: 12, padding: 16, marginBottom: 12,
        borderWidth: 1, borderColor: '#854442',
    },
    sectionHeader: {
        flexDirection: 'row', alignItems: 'center',
        marginBottom: 12, backgroundColor: 'transparent'
    },
    sectionIconContainer: {
        width: 36, height: 36, borderRadius: 18, backgroundColor: '#F5E6D3',
        justifyContent: 'center', alignItems: 'center', marginRight: 12,
    },
    sectionTitle: {
        fontSize: 18, fontWeight: 'bold', color: '#874E3B',
        fontFamily: 'LobsterTwoRegular',
    },
    logRefreshButton: {
        marginLeft: 'auto',
        width: 34, height: 34, borderRadius: 8,
        backgroundColor: '#F5E6D3',
        justifyContent: 'center', alignItems: 'center',
        borderWidth: 1, borderColor: '#854442',
    },
    buttonRow: {
        flexDirection: 'row', gap: 8, marginBottom: 8, backgroundColor: 'transparent'
    },
    actionButton: {
        flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
        backgroundColor: '#854442', paddingVertical: 12, paddingHorizontal: 12,
        borderRadius: 8, gap: 8, borderWidth: 1, borderColor: '#6B3E2D',
    },
    actionButtonDisabled: { backgroundColor: '#C4A484', borderColor: '#C4A484' },
    actionButtonText: { color: '#FFFEEA', fontSize: 13, fontWeight: 'bold' },
    addExpenseButton: { backgroundColor: '#854442', borderColor: '#854442' },
    previewButton: {
        backgroundColor: '#F5E6D3',
        borderColor: '#854442',
    },
    previewButtonText: { color: '#874E3B', fontSize: 13, fontWeight: 'bold' },
    exportButton: { backgroundColor: '#854442', borderColor: '#854442' },
    deleteButton: { backgroundColor: '#DC2626', borderColor: '#B91C1C' },
    // PREVIEW MODAL
    previewModalOverlay: {
        flex: 1, backgroundColor: 'rgba(0,0,0,0.7)',
        justifyContent: 'center', alignItems: 'center', padding: 16,
    },
    previewModalContainer: {
        width: '100%', maxWidth: 500, maxHeight: '85%',
        backgroundColor: '#FFFEEA', borderRadius: 16,
        borderWidth: 2, borderColor: '#854442', overflow: 'hidden',
    },
    previewModalHeader: {
        flexDirection: 'row', alignItems: 'center',
        padding: 16, backgroundColor: '#F5E6D3',
        borderBottomWidth: 1, borderBottomColor: '#854442',
    },
    previewModalTitle: {
        fontSize: 16, fontWeight: 'bold', color: '#874E3B',
        fontFamily: 'LobsterTwoRegular',backgroundColor: '#F5E6D3',
    },
    previewModalSubtitle: {
        fontSize: 11, color: '#8B7355', marginTop: 2, fontStyle: 'italic',backgroundColor: '#F5E6D3',
    },
    previewCloseButton: {
        width: 32, height: 32, borderRadius: 16, backgroundColor: '#FFFEEA',
        justifyContent: 'center', alignItems: 'center',
        borderWidth: 1, borderColor: '#854442',
    },
    previewScrollView: {
        maxHeight: 400, padding: 16, backgroundColor: '#FFFEEA',
    },
    previewText: {
        fontSize: 11, fontFamily: 'monospace', color: '#5A3921', lineHeight: 16,
    },
    previewModalActions: {
        flexDirection: 'row', gap: 8, padding: 16,
        backgroundColor: '#F5E6D3', borderTopWidth: 1, borderTopColor: '#854442',
    },
    previewCancelButton: {
        flex: 1, paddingVertical: 10, borderRadius: 6,
        backgroundColor: '#E8D8C8', borderWidth: 1, borderColor: '#854442',
        alignItems: 'center',
    },
    previewCancelButtonText: { color: '#874E3B', fontWeight: 'bold' },
    previewPrintButton: {
        flex: 2, paddingVertical: 10, borderRadius: 6,
        backgroundColor: '#854442', flexDirection: 'row',
        alignItems: 'center', justifyContent: 'center',
    },
    previewPrintButtonDisabled: { backgroundColor: '#C4A484' },
    previewPrintButtonText: { color: '#FFFEEA', fontWeight: 'bold' },
    // MODAL (Expenses)
    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
    modalScrollContainer: {
        flexGrow: 1, justifyContent: 'flex-end',
        paddingHorizontal: 20, paddingBottom: 20,
    },
    modalContent: {
        backgroundColor: '#FFFEEA', borderRadius: 16, padding: 20,
        borderWidth: 2, borderColor: '#854442', maxHeight: '80%',
    },
    modalHeader: {
        flexDirection: 'row', justifyContent: 'space-between',
        alignItems: 'center', marginBottom: 16, backgroundColor: 'transparent',
    },
    modalHeaderLeft: { flex: 1, backgroundColor: 'transparent' },
    modalHeaderRight: {
        flexDirection: 'row', alignItems: 'center', gap: 8,
        backgroundColor: 'transparent',
    },
    modalTitle: { fontSize: 20, fontWeight: 'bold', color: '#874E3B' },
    expensesCount: { fontSize: 12, color: '#8B7355', marginTop: 2 },
    closeButton: { padding: 4 },
    loadingContainer: { padding: 20, alignItems: 'center' },
    noDataContainer: { height: 180, justifyContent: 'center', alignItems: 'center' },
    noDataText: { fontSize: 12, color: '#8B7355', marginTop: 8 },
    printButton: {
        width: 40, height: 40, borderRadius: 8, backgroundColor: '#F5E6D3',
        justifyContent: 'center', alignItems: 'center',
        borderWidth: 1, borderColor: '#854442',
    },
    printButtonDisabled: { backgroundColor: '#F5E6D3', borderColor: '#C4A484' },
    // ✅ NEW: Delete All button style
    deleteAllButton: {
        width: 40, height: 40, borderRadius: 8, backgroundColor: '#FEF2F2',
        justifyContent: 'center', alignItems: 'center',
        borderWidth: 1, borderColor: '#DC2626',
    },
    deleteAllButtonDisabled: { backgroundColor: '#F5E6D3', borderColor: '#C4A484' },
    exportSummary: {
        backgroundColor: '#F5E6D3', padding: 12, borderRadius: 8,
        marginBottom: 12, borderWidth: 1, borderColor: '#854442',
    },
    exportSummaryText: {
        fontSize: 14, fontWeight: 'bold', color: '#874E3B', textAlign: 'center',
    },
    expensesListContainer: { maxHeight: 400, marginBottom: 16 },
    expenseDocument: {
        backgroundColor: '#F5E6D3', borderRadius: 8, padding: 12,
        marginBottom: 12, borderWidth: 1, borderColor: '#854442',
    },
    expenseDocHeader: {
        flexDirection: 'row', justifyContent: 'space-between',
        alignItems: 'center', marginBottom: 8, paddingBottom: 8,
        borderBottomWidth: 1, borderBottomColor: '#854442',
        backgroundColor: 'transparent',
    },
    expenseDocDate: { fontSize: 12, fontWeight: '600', color: '#5A3921' },
    expenseDocTotal: { fontSize: 14, fontWeight: 'bold', color: '#874E3B' },
    expenseItem: {
        flexDirection: 'row', justifyContent: 'space-between',
        alignItems: 'center', paddingVertical: 4, backgroundColor: 'transparent',
    },
    expenseDescription: { flex: 2, backgroundColor: 'transparent' },
    expenseCost: { flex: 1, alignItems: 'flex-end', backgroundColor: 'transparent' },
    expenseText: { fontSize: 12, color: '#5A3921' },
    modalButtons: { flexDirection: 'row', gap: 12, marginTop: 20, backgroundColor: 'transparent' },
    modalButton: {
        flex: 1, paddingVertical: 12, borderRadius: 8,
        alignItems: 'center', justifyContent: 'center',
    },
    closeExpenseButton: { backgroundColor: '#874E3B', borderWidth: 1, borderColor: '#874E3B' },
    closeExpenseButtonText: { color: '#FFFEEA', fontWeight: 'bold', fontSize: 16 },
    tableHeader: {
        flexDirection: 'row', borderBottomWidth: 2, borderBottomColor: '#874E3B',
        marginBottom: 8, paddingBottom: 8, backgroundColor: 'transparent',
    },
    tableContainer: { maxHeight: 200 },
    tableRow: {
        flexDirection: 'row', paddingVertical: 8, alignItems: 'center',
        backgroundColor: 'transparent',
    },
    totalRow: {
        flexDirection: 'row', borderTopWidth: 2, borderTopColor: '#854442',
        paddingVertical: 12, marginTop: 8, borderBottomWidth: 2,
        backgroundColor: 'transparent', borderBottomColor: '#854442',
        borderLeftColor: '#854442', borderLeftWidth: 2,
        borderRightColor: '#854442', borderRightWidth: 2,
    },
    tableCell: { paddingHorizontal: 8, justifyContent: 'center', backgroundColor: 'transparent' },
    headerCell: { paddingVertical: 8 },
    headerText: { fontSize: 16, fontWeight: 'bold', color: '#874E3B', textAlign: 'center' },
    textInput: {
        borderWidth: 1, borderColor: '#854442', borderRadius: 4,
        padding: 8, fontSize: 14, color: '#5A3921',
        backgroundColor: '#FFFEEA', textAlign: 'center',
    },
    totalLabel: { fontSize: 16, fontWeight: 'bold', color: '#874E3B', textAlign: 'center' },
    totalValue: { fontSize: 16, fontWeight: 'bold', color: '#16A34A', textAlign: 'center' },
    addButton: {
        width: 32, height: 32, borderRadius: 16, backgroundColor: '#F0FDF4',
        justifyContent: 'center', alignItems: 'center',
        borderWidth: 1, borderColor: '#16A34A',
    },
    removeButton: {
        width: 28, height: 28, borderRadius: 14, backgroundColor: '#FEF2F2',
        justifyContent: 'center', alignItems: 'center',
        borderWidth: 1, borderColor: '#DC2626',
    },
    cancelButton: { backgroundColor: '#F5E6D3', borderWidth: 1, borderColor: '#854442' },
    saveButton: { backgroundColor: '#874E3B', borderWidth: 1, borderColor: '#874E3B' },
    saveButtonDisabled: { backgroundColor: '#C4A484', borderColor: '#C4A484' },
    cancelButtonText: { color: '#874E3B', fontWeight: 'bold', fontSize: 16 },
    saveButtonText: { color: '#FFFEEA', fontWeight: 'bold', fontSize: 16 },
});