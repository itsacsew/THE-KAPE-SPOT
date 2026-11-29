// app/(tabs)/sales-expense.tsx
import { useState, useEffect } from 'react';
import {
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    ImageBackground,
    Dimensions,
    View,
    Modal,
    TextInput,
    Alert,
    KeyboardAvoidingView,
    Platform,
    PermissionsAndroid,
    ActivityIndicator
} from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Feather } from "@expo/vector-icons";
import Navbar from '@/components/Navbar';
import { NetworkScanner } from '@/lib/network-scanner';
import { useFocusEffect } from '@react-navigation/native';
import React from 'react';
import { OfflineSyncService } from '@/lib/offline-sync';
import { Svg, Line, Rect, Text as SvgText, G } from 'react-native-svg';
import {
    getFirestore,
    collection,
    getDocs,
    query,
    where,
    orderBy,
    addDoc,
    serverTimestamp,
    deleteDoc,
    doc,
    onSnapshot
} from 'firebase/firestore';
import { app } from '@/lib/firebase-config';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import BleManager from 'react-native-ble-manager';
import ReactNativeBlobUtil from 'react-native-blob-util'; 

interface OrderData {
    orderId: string;
    customerName: string;
    items: any[];
    subtotal: number;
    total: number;
    timestamp: string;
    status: 'unpaid' | 'paid' | 'cancelled';
    firebaseId?: string;
}

interface SalesData {
    date: string;
    sales: number;
    orders: number;
    customers: string[];
}

interface ExpenseItem {
    id?: string;
    description: string;
    cost: number;
    timestamp: any;
    createdAt?: string;
}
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

const { width, height } = Dimensions.get('window');
const CHART_WIDTH = (width - 100) / 2;
const CHART_HEIGHT = 180;

// Simple Bar Chart Component (supports both small and expanded mode)
const SimpleBarChart = ({ 
    data, 
    labels, 
    color = '#874E3B', 
    title, 
    expanded = false 
}: { 
    data: number[], 
    labels: string[], 
    color?: string, 
    title: string, 
    expanded?: boolean 
}) => {
    const maxValue = Math.max(...data, 1);
    
    // Adjust size based on expanded mode
    const chartWidth = expanded ? width - 80 : CHART_WIDTH;
    const chartHeight = expanded ? height * 0.45 : CHART_HEIGHT;
    const barWidth = (chartWidth - 40) / data.length;

    return (
        <View style={expanded ? styles.chartWrapperExpanded : styles.chartWrapper}>
            {!expanded && <ThemedText style={styles.chartMiniTitle}>{title}</ThemedText>}
            <Svg width={chartWidth} height={chartHeight}>
                <SvgText x="10" y="15" fontSize={expanded ? "12" : "8"} fill="#5A3921">₱{maxValue}</SvgText>
                <SvgText x="10" y={chartHeight / 2} fontSize={expanded ? "12" : "8"} fill="#5A3921">₱{Math.round(maxValue / 2)}</SvgText>
                <SvgText x="10" y={chartHeight - 5} fontSize={expanded ? "12" : "8"} fill="#5A3921">₱0</SvgText>

                <Line
                    x1="30"
                    y1="0"
                    x2="30"
                    y2={chartHeight}
                    stroke="#E8D8C8"
                    strokeWidth="1"
                />

                {data.map((value, index) => {
                    const barHeight = (value / maxValue) * (chartHeight - 40);
                    const x = 40 + (index * barWidth);
                    const y = chartHeight - 20 - barHeight;

                    return (
                        <G key={index}>
                            <Rect
                                x={x}
                                y={y}
                                width={barWidth - 6}
                                height={barHeight}
                                fill={color}
                                rx={expanded ? 6 : 3}
                            />
                            <SvgText
                                x={x + (barWidth - 6) / 2}
                                y={y - 5}
                                fontSize={expanded ? "14" : "8"}
                                fontWeight="bold"
                                fill="#5A3921"
                                textAnchor="middle"
                            >
                                {value}
                            </SvgText>
                            <SvgText
                                x={x + (barWidth - 6) / 2}
                                y={chartHeight - 5}
                                fontSize={expanded ? "14" : "8"}
                                fill="#5A3921"
                                textAnchor="middle"
                            >
                                {labels[index]}
                            </SvgText>
                        </G>
                    );
                })}
            </Svg>
        </View>
    );
};

// Recent Sales List Component
const RecentSalesList = ({ orders }: { orders: OrderData[] }) => {
    return (
        <ScrollView
            style={styles.activityList}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled={true}
        >
            {orders.slice(0, 10).map((order, index) => (
                <ThemedView key={order.orderId} style={styles.activityItem}>
                    <ThemedView style={styles.activityIcon}>
                        <Feather name="shopping-bag" size={16} color="#874E3B" />
                    </ThemedView>
                    <ThemedView style={styles.activityDetails}>
                        <ThemedText style={styles.activityCustomer}>
                            {order.customerName}
                        </ThemedText>
                        <ThemedText style={styles.activityTime}>
                            {new Date(order.timestamp).toLocaleDateString()} •
                            {new Date(order.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </ThemedText>
                    </ThemedView>
                    <ThemedText style={styles.activityAmount}>
                        ₱{order.total.toFixed(2)}
                    </ThemedText>
                </ThemedView>
            ))}
            {orders.length === 0 && (
                <ThemedView style={styles.noDataContainer}>
                    <ThemedText style={styles.noDataText}>No recent sales</ThemedText>
                </ThemedView>
            )}
        </ScrollView>
    );
};

export default function SalesExpenseScreen() {
    const [orders, setOrders] = useState<OrderData[]>([]);
    const [loading, setLoading] = useState(false);
    const [isOnlineMode, setIsOnlineMode] = useState<boolean>(false);
    const [salesData, setSalesData] = useState<SalesData[]>([]);
    const [modalVisible, setModalVisible] = useState(false);
    const [savingExpense, setSavingExpense] = useState(false);
    const [expenseRows, setExpenseRows] = useState([{ description: '', cost: '' }]);
    const [expensesModalVisible, setExpensesModalVisible] = useState(false);
    const [allExpenses, setAllExpenses] = useState<ExpenseDocument[]>([]);
    const [loadingExpenses, setLoadingExpenses] = useState(false);
    const [exportingExpenses, setExportingExpenses] = useState(false);
    
    // TODAY TOTAL
    const [todayTotal, setTodayTotal] = useState(0);
    
    // EXPANDED CHART STATE
    const [expandedChart, setExpandedChart] = useState<'sales' | 'orders' | null>(null);
    
    const [isBluetoothConnected, setIsBluetoothConnected] = useState<boolean>(false);
    const [bluetoothDeviceName, setBluetoothDeviceName] = useState<string>('');
    const [bluetoothConnection, setBluetoothConnection] = useState<BluetoothConnection | null>(null);
    const [lastUpdate, setLastUpdate] = useState<string>('');
    const [hasFirebaseData, setHasFirebaseData] = useState<boolean>(false);
    const [checkingFirebase, setCheckingFirebase] = useState<boolean>(false);

    // Initialize Firebase
    const db = getFirestore(app);

    // ==========================================
    // MIDNIGHT AUTO-RESET TIMER LOGIC
    // ==========================================
    useEffect(() => {
        let timer: ReturnType<typeof setTimeout>;

        const scheduleMidnightReset = () => {
            const now = new Date();
            const midnight = new Date(
                now.getFullYear(),
                now.getMonth(),
                now.getDate() + 1,
                0, 0, 0, 0
            );
            
            const msUntilMidnight = midnight.getTime() - now.getTime();

            timer = setTimeout(() => {
                setTodayTotal(0);
                setSalesData([]);
                setOrders([]);
                
                setTimeout(() => {
                    loadOrders();
                    scheduleMidnightReset();
                }, 2000);
                
            }, msUntilMidnight);
        };

        scheduleMidnightReset();

        return () => {
            if (timer) clearTimeout(timer);
        };
    }, []);

    // ==========================================
    // CHECK DATE CHANGE ON FOCUS
    // ==========================================
    const [lastCheckDate, setLastCheckDate] = useState<string>(new Date().toDateString());

    useFocusEffect(
        React.useCallback(() => {
            const currentDate = new Date().toDateString();
            
            if (currentDate !== lastCheckDate) {
                setTodayTotal(0);
                setSalesData([]);
                setOrders([]);
                setLastCheckDate(currentDate);
            }
            
            loadOrders();
            checkFirebaseData();
        }, [lastCheckDate])
    );

    // Real-time Firebase listener for sales data and today's total
    useEffect(() => {
        const setupRealTimeSalesListener = async () => {
            try {
                const connectionMode = await getConnectionMode();

                if (connectionMode === 'online') {
                    const ordersCollection = collection(db, 'orders');
                    const ordersQuery = query(
                        ordersCollection,
                        orderBy('timestamp', 'desc')
                    );

                    const unsubscribe = onSnapshot(ordersQuery, (snapshot) => {
                        const firebaseOrders: OrderData[] = [];

                        snapshot.forEach((doc) => {
                            const data = doc.data();
                            const order: OrderData = {
                                orderId: data.orderId || doc.id,
                                customerName: data.customerName || 'Unknown Customer',
                                items: data.items || [],
                                subtotal: Number(data.subtotal) || 0,
                                total: Number(data.total) || 0,
                                timestamp: data.timestamp || data.created_at || new Date().toISOString(),
                                status: data.status || 'paid',
                                firebaseId: doc.id
                            };
                            firebaseOrders.push(order);
                        });

                        const hasData = firebaseOrders.length > 0;
                        setHasFirebaseData(hasData);

                        const paidOrders = firebaseOrders.filter(order => order.status === 'paid');

                        setOrders(paidOrders);
                        processSalesData(paidOrders);
                        calculateTodayTotal(paidOrders);
                        setLastUpdate(new Date().toLocaleTimeString());
                    });

                    return () => unsubscribe();
                } else {
                    loadOrders();
                }
            } catch (error) {
                loadOrders();
            }
        };

        setupRealTimeSalesListener();
    }, []);

    // Real-time Firebase listener for expenses
    useEffect(() => {
        const setupRealTimeExpensesListener = async () => {
            try {
                const connectionMode = await getConnectionMode();

                if (connectionMode === 'online') {
                    const expensesCollection = collection(db, 'expenses');
                    const expensesQuery = query(
                        expensesCollection,
                        orderBy('timestamp', 'desc')
                    );

                    const unsubscribe = onSnapshot(expensesQuery, (snapshot) => {
                        const expensesData: ExpenseDocument[] = snapshot.docs.map(doc => {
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
                    });

                    return () => unsubscribe();
                }
            } catch (error) {
                console.log('❌ Real-time expenses listener error:', error);
            }
        };

        setupRealTimeExpensesListener();
    }, []);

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
            Alert.alert('Error', 'Failed to load expenses');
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

    const calculateTodayTotal = (allOrders: OrderData[]) => {
        const now = new Date();
        const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const tomorrowStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);

        const todayTotal = allOrders
            .filter(order => {
                const orderDate = new Date(order.timestamp);
                return orderDate >= todayStart && orderDate < tomorrowStart;
            })
            .reduce((total, order) => total + order.total, 0);

        setTodayTotal(todayTotal);
    };

    const loadOrders = async () => {
        setLoading(true);
        try {
            const syncService = OfflineSyncService.getInstance();
            const connectionMode = await getConnectionMode();

            let allOrders: OrderData[] = [];

            if (connectionMode === 'offline') {
                const localOrders = await syncService.getPendingReceipts();
                allOrders = localOrders.filter(order => order.status === 'paid');
                setHasFirebaseData(false);
            } else {
                try {
                    const ordersCollection = collection(db, 'orders');
                    const ordersQuery = query(
                        ordersCollection,
                        orderBy('timestamp', 'desc')
                    );

                    const ordersSnapshot = await getDocs(ordersQuery);

                    const firebaseOrders: OrderData[] = ordersSnapshot.docs.map(doc => {
                        const data = doc.data();
                        return {
                            orderId: data.orderId || doc.id,
                            customerName: data.customerName || 'Unknown Customer',
                            items: data.items || [],
                            subtotal: Number(data.subtotal) || 0,
                            total: Number(data.total) || 0,
                            timestamp: data.timestamp || data.created_at || new Date().toISOString(),
                            status: data.status || 'paid',
                            firebaseId: doc.id
                        };
                    });

                    setHasFirebaseData(firebaseOrders.length > 0);
                    allOrders = firebaseOrders.filter(order => order.status === 'paid');

                } catch (firebaseError) {
                    const localOrders = await syncService.getPendingReceipts();
                    allOrders = localOrders.filter(order => order.status === 'paid');
                    setHasFirebaseData(false);
                }
            }

            allOrders.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
            setOrders(allOrders);
            processSalesData(allOrders);
            calculateTodayTotal(allOrders);
            setLastUpdate(new Date().toLocaleTimeString());

        } catch (error) {
            try {
                const syncService = OfflineSyncService.getInstance();
                const localOrders = await syncService.getPendingReceipts();
                const filteredOrders = localOrders.filter(order => order.status === 'paid');
                filteredOrders.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
                setOrders(filteredOrders);
                processSalesData(filteredOrders);
                calculateTodayTotal(filteredOrders);
                setLastUpdate(new Date().toLocaleTimeString());
                setHasFirebaseData(false);
            } catch (fallbackError) {
                setOrders([]);
                setHasFirebaseData(false);
            }
        } finally {
            setLoading(false);
        }
    };

    const checkFirebaseData = async () => {
        try {
            const connectionMode = await getConnectionMode();

            if (connectionMode === 'online') {
                setCheckingFirebase(true);
                const ordersCollection = collection(db, 'orders');
                const snapshot = await getDocs(ordersCollection);
                const hasData = !snapshot.empty;
                setHasFirebaseData(hasData);
            }
        } catch (error) {
            setHasFirebaseData(false);
        } finally {
            setCheckingFirebase(false);
        }
    };

    // ==========================================
    // PROCESS SALES DATA BY MORNING AND AFTERNOON
    // ==========================================
    const processSalesData = (ordersData: OrderData[]) => {
        const now = new Date();

        const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const tomorrowStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);

        const filteredOrders = ordersData.filter(order => {
            const orderDate = new Date(order.timestamp);
            return orderDate >= todayStart && orderDate < tomorrowStart;
        });

        const groupedData: { [key: string]: SalesData } = {
            'Morning': {
                date: 'Morning',
                sales: 0,
                orders: 0,
                customers: []
            },
            'Afternoon': {
                date: 'Afternoon',
                sales: 0,
                orders: 0,
                customers: []
            }
        };

        filteredOrders.forEach(order => {
            const date = new Date(order.timestamp);
            const hours = date.getHours();
            
            let period: 'Morning' | 'Afternoon';
            
            if (hours >= 6 && hours <= 12) {
                period = 'Morning';
            } else if (hours >= 13 && hours <= 20) {
                period = 'Afternoon';
            } else if (hours < 6) {
                period = 'Morning';
            } else {
                period = 'Afternoon';
            }

            groupedData[period].sales += order.total;
            groupedData[period].orders += 1;
            if (!groupedData[period].customers.includes(order.customerName)) {
                groupedData[period].customers.push(order.customerName);
            }
        });

        const sortedData = [groupedData['Morning'], groupedData['Afternoon']];

        setSalesData(sortedData);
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

        } catch (error) {
            Alert.alert('Error', 'Failed to save expenses. Please try again.');
        } finally {
            setSavingExpense(false);
        }
    };

    const openExpenseModal = () => {
        setExpenseRows([{ description: '', cost: '' }]);
        setModalVisible(true);
    };

    const closeExpenseModal = () => {
        setExpenseRows([{ description: '', cost: '' }]);
        setModalVisible(false);
    };

    const getTotalExpenses = () => {
        return expenseRows.reduce((total, row) => {
            const cost = parseFloat(row.cost);
            return total + (isNaN(cost) ? 0 : cost);
        }, 0);
    };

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

    const isPrintDataTooLarge = (data: string, maxSize: number = 2000): boolean => {
        const byteLength = new TextEncoder().encode(data).length;
        return byteLength > maxSize;
    };

    const generateExpensesReceiptContent = (): string => {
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

        return receiptContent;
    };

    const printTodaySales = async () => {
        if (!isBluetoothConnected || !bluetoothConnection) {
            Alert.alert('Bluetooth Not Connected', 'Please connect to a Bluetooth printer first in Settings.');
            return;
        }

        try {
            const currentDate = new Date().toLocaleDateString();
            const currentTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

            const receiptContent = `
KAPE SPOT
------------
DATE: ${currentDate}
TIME: ${currentTime}
------------
TOTAL TODAY SALES
₱${todayTotal.toFixed(2)}
------------
Thank you!
        `.trim();

            await sendToBluetoothPrinter(receiptContent);

        } catch (error) {
            Alert.alert('Print Error', 'Failed to print today sales. Please check printer connection.');
        }
    };

    const printAllExpenses = async () => {
        if (!isBluetoothConnected || !bluetoothConnection) {
            Alert.alert('Bluetooth Not Connected', 'Please connect to a Bluetooth printer first in Settings.');
            return;
        }

        if (allExpenses.length === 0) {
            Alert.alert('No Data', 'There are no expenses to print.');
            return;
        }

        try {
            const receiptContent = generateExpensesReceiptContent();
            await sendToBluetoothPrinter(receiptContent);
        } catch (error) {
            Alert.alert('Print Error', 'Failed to print all expenses. Please check printer connection.');
        }
    };

    const printLargeExpensesInBatches = async () => {
        if (allExpenses.length === 0) {
            Alert.alert('No Data', 'There are no expenses to print.');
            return;
        }

        const receiptContent = generateExpensesReceiptContent();

        if (isPrintDataTooLarge(receiptContent, 1500)) {
            Alert.alert(
                'Large Data Detected',
                `This report contains ${allExpenses.length} batches and ${allExpenses.reduce((total, doc) => total + doc.expenses.length, 0)} items. It might take longer to print. Continue?`,
                [
                    { text: 'Cancel', style: 'cancel' },
                    {
                        text: 'Continue',
                        onPress: () => printAllExpenses()
                    }
                ]
            );
        } else {
            await printAllExpenses();
        }
    };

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
            const textNormal = [0x1B, 0x21, 0x00];
            const centerAlign = [0x1B, 0x61, 0x01];
            const leftAlign = [0x1B, 0x61, 0x00];
            const lineFeed = [0x0A];
            const paperCut = [0x1D, 0x56, 0x41, 0x10];

            const textBytes = Array.from(new TextEncoder().encode(data));

            const CHUNK_SIZE = 100;
            const chunks: number[][] = [];

            const firstChunk = [
                ...initializePrinter,
                ...centerAlign,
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

            if (!isBluetoothConnected) {
                errorMessage += ' Bluetooth connection lost.';
            }

            throw new Error(errorMessage);
        }
    };

    const getTotalSales = () => {
        return salesData.reduce((total, item) => total + item.sales, 0);
    };

    const getTotalOrders = () => {
        return salesData.reduce((total, item) => total + item.orders, 0);
    };

    const getTotalCustomers = () => {
        const allCustomers = new Set();
        salesData.forEach(item => {
            item.customers.forEach(customer => allCustomers.add(customer));
        });
        return allCustomers.size;
    };

    const getAverageOrderValue = () => {
        const totalOrders = getTotalOrders();
        return totalOrders > 0 ? getTotalSales() / totalOrders : 0;
    };

    const deleteExpenseBatch = async (expenseId: string) => {
        try {
            if (!isOnlineMode) {
                Alert.alert('Offline Mode', 'Cannot delete expenses while offline. Please connect to internet.');
                return;
            }

            Alert.alert(
                'Delete Expense Batch',
                'Are you sure you want to delete this expense batch?',
                [
                    { text: 'Cancel', style: 'cancel' },
                    {
                        text: 'Delete',
                        style: 'destructive',
                        onPress: async () => {
                            try {
                                await deleteDoc(doc(db, 'expenses', expenseId));
                                Alert.alert('Success', 'Expense batch deleted successfully!');
                                loadAllExpenses();
                            } catch (error) {
                                Alert.alert('Error', 'Failed to delete expense batch.');
                            }
                        }
                    }
                ]
            );
        } catch (error) {
            Alert.alert('Error', 'Failed to delete expense batch.');
        }
    };

    const deleteAllExpenses = async () => {
        try {
            if (!isOnlineMode) {
                Alert.alert('Offline Mode', 'Cannot delete expenses while offline. Please connect to internet.');
                return;
            }

            if (allExpenses.length === 0) {
                Alert.alert('No Data', 'There are no expenses to delete.');
                return;
            }

            Alert.alert(
                'Delete All Expenses',
                `Are you sure you want to delete ALL ${allExpenses.length} expense batches? This action cannot be undone.`,
                [
                    { text: 'Cancel', style: 'cancel' },
                    {
                        text: 'Delete All',
                        style: 'destructive',
                        onPress: async () => {
                            try {
                                setLoadingExpenses(true);
                                const deletePromises = allExpenses.map(expense =>
                                    deleteDoc(doc(db, 'expenses', expense.id!))
                                );

                                await Promise.all(deletePromises);
                                Alert.alert('Success', 'All expenses deleted successfully!');
                                setAllExpenses([]);
                            } catch (error) {
                                Alert.alert('Error', 'Failed to delete all expenses.');
                            } finally {
                                setLoadingExpenses(false);
                            }
                        }
                    }
                ]
            );
        } catch (error) {
            Alert.alert('Error', 'Failed to delete all expenses.');
        }
    };

    return (
        <ThemedView style={styles.container}>
            <Navbar activeNav="sales-expense" />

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
                                    <ThemedText style={styles.mainTitle}>Sales & Revenue</ThemedText>
                                    <ThemedView style={styles.headerButtons}>
                                        <TouchableOpacity
                                            style={styles.listButton}
                                            onPress={openExpenseModal}
                                        >
                                            <Feather name="dollar-sign" size={18} color="#854442" />
                                        </TouchableOpacity>
                                        <TouchableOpacity
                                            style={styles.listButton}
                                            onPress={openExpensesModal}
                                        >
                                            <Feather name="list" size={18} color="#854442" />
                                        </TouchableOpacity>
                                        <TouchableOpacity
                                            style={[
                                                styles.printerButton,
                                                !isBluetoothConnected && styles.printerButtonDisabled
                                            ]}
                                            onPress={printTodaySales}
                                            disabled={!isBluetoothConnected}
                                        >
                                            <Feather
                                                name="printer"
                                                size={18}
                                                color={isBluetoothConnected ? "#874E3B" : "#C4A484"}
                                            />
                                        </TouchableOpacity>
                                        <TouchableOpacity
                                            style={styles.reloadButton}
                                            onPress={loadOrders}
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

                                <ThemedView style={styles.todayTotalContainer}>
                                    <ThemedText style={styles.todayTotalLabel}>TODAY'S SALES</ThemedText>
                                    <ThemedText style={styles.todayTotalValue}>₱{todayTotal.toFixed(2)}</ThemedText>
                                </ThemedView>
                            </ThemedView>
                        </ThemedView>

                        {/* All Expenses View Modal */}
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
                                                    onPress={printLargeExpensesInBatches}
                                                    disabled={!isBluetoothConnected || allExpenses.length === 0}
                                                >
                                                    <Feather
                                                        name="printer"
                                                        size={18}
                                                        color={(!isBluetoothConnected || allExpenses.length === 0) ? "#C4A484" : "#874E3B"}
                                                    />
                                                </TouchableOpacity>
                                                <TouchableOpacity
                                                    style={[styles.exportButton, exportingExpenses && styles.exportButtonDisabled]}
                                                    onPress={exportExpensesToCSV}
                                                    disabled={exportingExpenses || allExpenses.length === 0}
                                                >
                                                    {exportingExpenses ? (
                                                        <ActivityIndicator size="small" color="#FFFEEA" />
                                                    ) : (
                                                        <Feather name="download" size={18} color="#FFFEEA" />
                                                    )}
                                                </TouchableOpacity>
                                                <TouchableOpacity
                                                    style={styles.deleteAllButton}
                                                    onPress={deleteAllExpenses}
                                                    disabled={allExpenses.length === 0}
                                                >
                                                    <Feather name="trash-2" size={18} color={allExpenses.length === 0 ? "#C4A484" : "#DC2626"} />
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

                        {/* Summary Cards - 1x4 Single Row */}
                        <ThemedView style={styles.summaryRow}>
                            <ThemedView style={styles.summaryCard}>
                                <ThemedView style={styles.summaryIconContainer}>
                                    <Feather name="dollar-sign" size={20} color="#16A34A" />
                                </ThemedView>
                                <ThemedText style={styles.summaryValue}>₱{getTotalSales().toFixed(2)}</ThemedText>
                                <ThemedText style={styles.summaryLabel}>
                                    Today's{'\n'}Sales
                                </ThemedText>
                            </ThemedView>

                            <ThemedView style={styles.summaryCard}>
                                <ThemedView style={styles.summaryIconContainer}>
                                    <Feather name="shopping-bag" size={20} color="#874E3B" />
                                </ThemedView>
                                <ThemedText style={styles.summaryValue}>{getTotalOrders()}</ThemedText>
                                <ThemedText style={styles.summaryLabel}>
                                    Today's{'\n'}Orders
                                </ThemedText>
                            </ThemedView>

                            <ThemedView style={styles.summaryCard}>
                                <ThemedView style={styles.summaryIconContainer}>
                                    <Feather name="users" size={20} color="#D97706" />
                                </ThemedView>
                                <ThemedText style={styles.summaryValue}>{getTotalCustomers()}</ThemedText>
                                <ThemedText style={styles.summaryLabel}>
                                    Total{'\n'}Customers
                                </ThemedText>
                            </ThemedView>
                        </ThemedView>

                        {/* Charts Section - Side by Side (Clickable) */}
                        <ThemedView style={styles.chartsRow}>
                            <TouchableOpacity 
                                style={styles.chartSection}
                                onPress={() => setExpandedChart('sales')}
                                activeOpacity={0.7}
                            >
                                <ThemedView style={styles.chartHeader}>
                                    <ThemedText style={styles.chartTitle}>Sales</ThemedText>
                                    <ThemedText style={styles.chartSubtitle}>Today</ThemedText>
                                    <Feather name="maximize-2" size={12} color="#854442" style={styles.expandIcon} />
                                </ThemedView>

                                {salesData.length > 0 ? (
                                    <SimpleBarChart
                                        data={salesData.map(item => item.sales)}
                                        labels={salesData.map(item => item.date)}
                                        color="#854442"
                                        title="Sales Trend (Today)"
                                    />
                                ) : (
                                    <ThemedView style={styles.noDataContainer}>
                                        <Feather name="bar-chart-2" size={32} color="#854442" />
                                        <ThemedText style={styles.noDataText}>No sales today</ThemedText>
                                    </ThemedView>
                                )}
                            </TouchableOpacity>

                            <TouchableOpacity 
                                style={styles.chartSection}
                                onPress={() => setExpandedChart('orders')}
                                activeOpacity={0.7}
                            >
                                <ThemedView style={styles.chartHeader}>
                                    <ThemedText style={styles.chartTitle}>Orders</ThemedText>
                                    <ThemedText style={styles.chartSubtitle}>Order Count</ThemedText>
                                    <Feather name="maximize-2" size={12} color="#854442" style={styles.expandIcon} />
                                </ThemedView>

                                {salesData.length > 0 ? (
                                    <SimpleBarChart
                                        data={salesData.map(item => item.orders)}
                                        labels={salesData.map(item => item.date)}
                                        color="#854442"
                                        title="Orders Trend (Today)"
                                    />
                                ) : (
                                    <ThemedView style={styles.noDataContainer}>
                                        <Feather name="bar-chart-2" size={32} color="#854442" />
                                        <ThemedText style={styles.noDataText}>No orders today</ThemedText>
                                    </ThemedView>
                                )}
                            </TouchableOpacity>
                        </ThemedView>

                        {/* Recent Activity */}
                        <ThemedView style={styles.recentActivitySection}>
                            <ThemedView style={styles.activityHeader}>
                                <ThemedText style={styles.sectionTitle}>Recent Sales</ThemedText>
                                <ThemedText style={styles.activitySubtitle}>Today's Transactions</ThemedText>
                            </ThemedView>

                            <RecentSalesList orders={orders} />
                        </ThemedView>
                    </ThemedView>
                </ScrollView>
            </ImageBackground>

            {/* ========================================== */}
            {/* EXPANDED CHART MODAL */}
            {/* ========================================== */}
            <Modal
                animationType="fade"
                transparent={true}
                visible={expandedChart !== null}
                onRequestClose={() => setExpandedChart(null)}
            >
                <ThemedView style={styles.expandedModalOverlay}>
                    <ThemedView style={styles.expandedModalContent}>
                        {/* Header */}
                        <ThemedView style={styles.expandedModalHeader}>
                            <ThemedText style={styles.expandedModalTitle}>
                                {expandedChart === 'sales' ? 'Sales Trend' : 'Orders Trend'}
                            </ThemedText>
                            <TouchableOpacity 
                                style={styles.expandedCloseButton}
                                onPress={() => setExpandedChart(null)}
                            >
                                <Feather name="x" size={24} color="#874E3B" />
                            </TouchableOpacity>
                        </ThemedView>

                        {/* Subtitle */}
                        <ThemedText style={styles.expandedModalSubtitle}>
                            Today's Data (Morning vs Afternoon)
                        </ThemedText>

                        {/* Chart */}
                        <ThemedView style={styles.expandedChartContainer}>
                            {salesData.length > 0 ? (
                                <SimpleBarChart
                                    data={expandedChart === 'sales' 
                                        ? salesData.map(item => item.sales) 
                                        : salesData.map(item => item.orders)}
                                    labels={salesData.map(item => item.date)}
                                    color="#854442"
                                    title={expandedChart === 'sales' ? 'Sales' : 'Orders'}
                                    expanded={true}
                                />
                            ) : (
                                <ThemedView style={styles.noDataContainer}>
                                    <Feather name="bar-chart-2" size={48} color="#854442" />
                                    <ThemedText style={styles.noDataText}>No data available</ThemedText>
                                </ThemedView>
                            )}
                        </ThemedView>

                        {/* Summary Breakdown */}
                        {salesData.length > 0 && (
                            <ThemedView style={styles.expandedBreakdown}>
                                <ThemedText style={styles.expandedBreakdownTitle}>Breakdown</ThemedText>
                                
                                {salesData.map((item, index) => (
                                    <ThemedView key={index} style={styles.expandedBreakdownRow}>
                                        <ThemedView style={styles.expandedBreakdownLabelContainer}>
                                            <Feather 
                                                name={item.date === 'Morning' ? 'sunrise' : 'sunset'} 
                                                size={16} 
                                                color="#874E3B" 
                                            />
                                            <ThemedText style={styles.expandedBreakdownLabel}>
                                                {item.date}
                                            </ThemedText>
                                        </ThemedView>
                                        <ThemedText style={styles.expandedBreakdownValue}>
                                            {expandedChart === 'sales' 
                                                ? `₱${item.sales.toFixed(2)}`
                                                : `${item.orders} orders`}
                                        </ThemedText>
                                    </ThemedView>
                                ))}
                            </ThemedView>
                        )}

                        {/* Close Button */}
                        <TouchableOpacity 
                            style={styles.expandedModalCloseButton}
                            onPress={() => setExpandedChart(null)}
                        >
                            <ThemedText style={styles.expandedModalCloseButtonText}>Close</ThemedText>
                        </TouchableOpacity>
                    </ThemedView>
                </ThemedView>
            </Modal>

            {/* Expense Modal */}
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
    todayTotalContainer: {
        alignItems: 'center',
        backgroundColor: '#854442',
        borderRadius: 12,
        paddingVertical: 16,
        paddingHorizontal: 20,
        marginBottom: 12,
        borderWidth: 2,
        borderColor: '#6B3E2D',
    },
    todayTotalLabel: {
        fontSize: 14,
        fontWeight: 'bold',
        color: '#F5E6D3',
        letterSpacing: 1,
        marginBottom: 4,
    },
    todayTotalValue: {
        fontSize: 32,
        fontWeight: 'bold',
        color: '#FFFEEA',
        fontFamily: 'LobsterTwoRegular',
    },
    todayOnlyBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        backgroundColor: '#874E3B',
        paddingVertical: 6,
        paddingHorizontal: 12,
        borderRadius: 20,
        alignSelf: 'center',
    },
    todayOnlyBadgeText: {
        fontSize: 11,
        fontWeight: 'bold',
        color: '#FFFEEA',
        letterSpacing: 0.5,
    },
    printerButton: {
        width: 35,
        height: 35,
        borderRadius: 8,
        backgroundColor: '#F5E6D3',
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#854442',
    },
    printerButtonDisabled: {
        backgroundColor: '#F5E6D3',
        borderColor: '#C4A484',
    },
    firebaseDataStatus: {
        fontSize: 12,
        fontWeight: '600',
        marginTop: 4,
        textAlign: 'center',
    },
    firebaseDataExists: {
        color: '#16A34A',
    },
    firebaseDataEmpty: {
        color: '#DC2626',
    },
    checkingFirebaseContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#FEF3C7',
        padding: 8,
        borderRadius: 6,
        marginBottom: 8,
        borderWidth: 1,
        borderColor: '#D97706',
    },
    checkingFirebaseText: {
        fontSize: 12,
        color: '#92400E',
        marginLeft: 8,
        fontWeight: '500',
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
    lastUpdateText: {
        fontSize: 11,
        color: '#8B7355',
        fontStyle: 'italic',
        marginBottom: 8,
        textAlign: 'center',
        fontWeight: 'bold'
    },
    loadingContainer: {
        padding: 20,
        alignItems: 'center',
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
    grandTotalContainer: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: 12,
        borderTopWidth: 2,
        borderTopColor: '#874E3B',
        marginTop: 8,
    },
    grandTotalLabel: {
        fontSize: 16,
        fontWeight: 'bold',
        color: '#874E3B',
    },
    grandTotalValue: {
        fontSize: 18,
        fontWeight: 'bold',
        color: '#16A34A',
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
    headerTop: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 8,
        backgroundColor: 'transparent'
    },
    headerButtons: {
        marginLeft: 3,
        flexDirection: 'row',
        gap: 8,
        backgroundColor: 'transparent'
    },
    listButton: {
        width: 35,
        height: 35,
        borderRadius: 8,
        backgroundColor: '#F5E6D3',
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#854442',
    },
    mainTitle: {
        fontSize: 28,
        color: '#854442',
        fontFamily: 'LobsterTwoItalic',
    },
    deleteAllButton: {
        width: 40,
        height: 40,
        borderRadius: 8,
        backgroundColor: '#FEF2F2',
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#DC2626',
    },
    modalHeaderLeft: {
        flex: 1,
        backgroundColor: 'transparent'
    },
    expensesCount: {
        fontSize: 12,
        color: '#8B7355',
        marginTop: 2,
    },
    modalHeaderRight: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: 'transparent'
    },
    exportButton: {
        width: 40,
        height: 40,
        borderRadius: 8,
        backgroundColor: '#16A34A',
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#16A34A',
    },
    exportButtonDisabled: {
        backgroundColor: '#C4A484',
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
    modeInfo: {
        fontSize: 12,
        color: '#874E3B',
        fontStyle: 'italic',
        marginBottom: 12,
    },
    reloadButton: {
        width: 35,
        height: 35,
        borderRadius: 8,
        backgroundColor: '#F5E6D3',
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#854442',
    },
    summaryRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginBottom: 16,
        backgroundColor: 'transparent'
    },
    summaryCard: {
        flex: 1,
        backgroundColor: "#FFFEEA",
        borderRadius: 12,
        padding: 12,
        marginHorizontal: 4,
        borderWidth: 1,
        borderColor: '#854442',
        alignItems: 'center',
        shadowColor: '#000',
        shadowOffset: {
            width: 0,
            height: 2,
        },
        shadowOpacity: 0.1,
        shadowRadius: 3.84,
        elevation: 5,
    },
    summaryIconContainer: {
        width: 36,
        height: 36,
        borderRadius: 18,
        backgroundColor: '#F5E6D3',
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 6,
    },
    summaryValue: {
        fontSize: 16,
        fontWeight: 'bold',
        color: '#874E3B',
        marginBottom: 2,
    },
    summaryLabel: {
        fontSize: 12,
        color: '#5A3921',
        textAlign: 'center',
        lineHeight: 14,
        minHeight: 28,
    },
    summaryLabel1: {
        fontSize: 12,
        color: '#5A3921',
        textAlign: 'center',
        lineHeight: 14,
        minHeight: 28,
        paddingHorizontal: 2, 
    },
    chartsRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginBottom: 16,
        backgroundColor: 'transparent'
    },
    chartSection: {
        flex: 1,
        backgroundColor: "rgba(223, 204, 175, 1)",
        borderRadius: 12,
        padding: 12,
        marginHorizontal: 6,
        borderWidth: 1,
        borderColor: '#854442',
    },
    chartHeader: {
        marginBottom: 12,
        alignItems: 'center',
        backgroundColor: 'transparent',
        position: 'relative',
    },
    chartTitle: {
        fontSize: 16,
        fontWeight: 'bold',
        color: '#854442',
        marginBottom: 2,
        textAlign: 'center',
    },
    chartSubtitle: {
        fontSize: 12,
        color: '#854442',
        textAlign: 'center',
        lineHeight: 14,
        minHeight: 28,     
        paddingHorizontal: 2,
    },
    expandIcon: {
        position: 'absolute',
        top: 0,
        right: 0,
    },
    chartWrapper: {
        alignItems: 'center',
        justifyContent: 'center',
    },
    chartWrapperExpanded: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 10,
    },
    chartMiniTitle: {
        fontSize: 12,
        fontWeight: 'bold',
        color: '#874E3B',
        marginBottom: 8,
        textAlign: 'center',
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
    recentActivitySection: {
        backgroundColor: "rgba(223, 204, 175, 1)",
        borderRadius: 12,
        padding: 16,
        marginBottom: 16,
        borderWidth: 1,
        borderColor: '#854442',
        height: 350,
    },
    activityHeader: {
        marginBottom: 12,
        alignItems: 'center',
        backgroundColor: 'transparent'
    },
    sectionTitle: {
        fontSize: 18,
        fontWeight: 'bold',
        color: '#874E3B',
        marginBottom: 4,
        textAlign: 'center',
    },
    activitySubtitle: {
        fontSize: 12,
        color: '#5A3921',
        textAlign: 'center',
        lineHeight: 14,
        minHeight: 28,
    },
    activityList: {
        flex: 1,
    },
    activityItem: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 10,
        borderBottomWidth: 1,
        borderBottomColor: '#E8D8C8',
        backgroundColor: 'transparent'
    },
    activityIcon: {
        width: 32,
        height: 32,
        borderRadius: 16,
        backgroundColor: '#F5E6D3',
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 12,
    },
    activityDetails: {
        flex: 1,
        backgroundColor: 'transparent'
    },
    activityCustomer: {
        fontSize: 14,
        fontWeight: '600',
        color: '#5A3921',
        marginBottom: 2,
    },
    activityTime: {
        fontSize: 11,
        color: '#8B7355',
    },
    activityAmount: {
        fontSize: 14,
        fontWeight: 'bold',
        color: '#874E3B',
    },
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
    modalTitle: {
        fontSize: 20,
        fontWeight: 'bold',
        color: '#874E3B',
    },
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
    closeButton: {
        padding: 4,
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
    // ==========================================
    // EXPANDED CHART MODAL STYLES
    // ==========================================
    expandedModalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.7)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 20,
    },
    expandedModalContent: {
        width: '100%',
        maxWidth: 500,
        backgroundColor: '#FFFEEA',
        borderRadius: 20,
        padding: 20,
        borderWidth: 2,
        borderColor: '#854442',
        shadowColor: '#000',
        shadowOffset: {
            width: 0,
            height: 10,
        },
        shadowOpacity: 0.3,
        shadowRadius: 20,
        elevation: 10,
    },
    expandedModalHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 8,
        backgroundColor: 'transparent',
    },
    expandedModalTitle: {
        fontSize: 22,
        fontWeight: 'bold',
        color: '#854442',
        fontFamily: 'LobsterTwoRegular',
    },
    expandedCloseButton: {
        padding: 4,
        backgroundColor: 'transparent',
    },
    expandedModalSubtitle: {
        fontSize: 13,
        color: '#8B7355',
        textAlign: 'center',
        marginBottom: 20,
        fontStyle: 'italic',
    },
    expandedChartContainer: {
        backgroundColor: 'rgba(223, 204, 175, 0.5)',
        borderRadius: 12,
        padding: 12,
        marginBottom: 16,
        borderWidth: 1,
        borderColor: '#854442',
    },
    expandedBreakdown: {
        backgroundColor: '#F5E6D3',
        borderRadius: 12,
        padding: 16,
        marginBottom: 16,
        borderWidth: 1,
        borderColor: '#854442',
    },
    expandedBreakdownTitle: {
        fontSize: 16,
        fontWeight: 'bold',
        color: '#854442',
        marginBottom: 12,
        textAlign: 'center',
    },
    expandedBreakdownRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: 10,
        borderBottomWidth: 1,
        borderBottomColor: '#E8D8C8',
        backgroundColor: 'transparent',
    },
    expandedBreakdownLabelContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: 'transparent',
    },
    expandedBreakdownLabel: {
        fontSize: 15,
        fontWeight: '600',
        color: '#5A3921',
    },
    expandedBreakdownValue: {
        fontSize: 16,
        fontWeight: 'bold',
        color: '#874E3B',
    },
    expandedModalCloseButton: {
        backgroundColor: '#874E3B',
        paddingVertical: 12,
        borderRadius: 10,
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#6B3E2D',
    },
    expandedModalCloseButtonText: {
        color: '#FFFEEA',
        fontWeight: 'bold',
        fontSize: 16,
    },
});